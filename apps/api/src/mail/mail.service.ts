import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import type { EmailAccount, EmailMessage, Prisma } from '@prisma/client';
import { AccountsService } from '../accounts/accounts.service';
import { PrismaService } from '../prisma/prisma.service';
import { open } from '../vault/vault';
import { cleanHtml, snippetOf, textToHtml } from './html';
import { downloadImage } from './images';
import { GmailProvider } from './providers/gmail';
import { GraphProvider } from './providers/graph';
import { ImapProvider } from './providers/imap';
import { Address, MailProvider, mapLimit, OutgoingReply } from './types';

/** Quantas mensagens da caixa de entrada sincronizar por conta. */
const SYNC_LIMIT = 75;
/** De quanto em quanto tempo sincronizar sozinho. */
const SYNC_EVERY_MS = 3 * 60 * 1000;
/** Quantas mensagens novas descarregar logo (corpo e imagens) em cada sincronização. */
const PREFETCH_PER_SYNC = 15;

type Action = 'read' | 'unread' | 'star' | 'unstar' | 'archive' | 'trash';

export interface ListItem {
  id: string;
  accountId: string;
  accountAddress: string;
  provider: EmailAccount['provider'];
  fromName: string | null;
  fromAddress: string | null;
  subject: string;
  snippet: string;
  receivedAt: Date;
  isRead: boolean;
  isStarred: boolean;
  hasAttachments: boolean;
}

@Injectable()
export class MailService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Mail');
  private timer?: NodeJS.Timeout;
  private syncing = new Map<string, Promise<void>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: AccountsService,
  ) {}

  onModuleInit() {
    // Primeira sincronização pouco depois de arrancar e depois de 3 em 3 minutos.
    setTimeout(() => void this.syncAll(), 5000);
    this.timer = setInterval(() => void this.syncAll(), SYNC_EVERY_MS);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  // ---------- Fornecedores ----------

  private provider(account: EmailAccount): MailProvider {
    if (account.provider === 'google') return new GmailProvider(() => this.accounts.accessToken(account));
    if (account.provider === 'microsoft') return new GraphProvider(() => this.accounts.accessToken(account));
    const creds = open<{ username: string; password: string }>(account.credentials);
    return new ImapProvider({
      imapHost: account.imapHost!,
      imapPort: account.imapPort ?? 993,
      smtpHost: account.smtpHost!,
      smtpPort: account.smtpPort ?? 465,
      smtpSecurity: account.smtpSecurity === 'starttls' ? 'starttls' : 'ssl-tls',
      username: creds.username,
      password: creds.password,
    });
  }

  private async withProvider<T>(account: EmailAccount, fn: (p: MailProvider) => Promise<T>): Promise<T> {
    const p = this.provider(account);
    try {
      return await fn(p);
    } finally {
      await p.close?.();
    }
  }

  // ---------- Sincronização ----------

  async syncAll(userId?: string): Promise<void> {
    const list = await this.prisma.emailAccount.findMany({ where: userId ? { userId } : {} });
    await Promise.all(list.map((a) => this.syncAccount(a)));
  }

  /** Evita duas sincronizações da mesma conta ao mesmo tempo. */
  syncAccount(account: EmailAccount): Promise<void> {
    const running = this.syncing.get(account.id);
    if (running) return running;
    const job = this.doSync(account).finally(() => this.syncing.delete(account.id));
    this.syncing.set(account.id, job);
    return job;
  }

  private async doSync(account: EmailAccount): Promise<void> {
    try {
      const fresh = await this.withProvider(account, (p) => p.listInbox(SYNC_LIMIT));
      const ids = new Set(fresh.map((m) => m.providerId));
      for (const m of fresh) {
        const data = {
          threadId: m.threadId ?? null,
          fromName: m.fromName ?? null,
          fromAddress: m.fromAddress ?? null,
          toList: m.to as unknown as Prisma.InputJsonValue,
          ccList: m.cc as unknown as Prisma.InputJsonValue,
          subject: m.subject,
          receivedAt: m.receivedAt,
          isRead: m.isRead,
          isStarred: m.isStarred,
          messageIdHeader: m.messageIdHeader ?? null,
          folder: 'inbox',
        };
        await this.prisma.emailMessage.upsert({
          where: { accountId_providerId: { accountId: account.id, providerId: m.providerId } },
          create: {
            accountId: account.id,
            providerId: m.providerId,
            ...data,
            snippet: m.snippet,
            hasAttachments: m.hasAttachments,
            references: m.references ?? null,
          },
          // Não apagar o snippet/anexos que já foram calculados ao abrir a mensagem.
          update: { ...data, ...(m.snippet ? { snippet: m.snippet } : {}), ...(m.hasAttachments ? { hasAttachments: true } : {}) },
        });
      }
      // Mensagens que saíram da caixa de entrada noutro sítio (arquivadas/apagadas no webmail).
      if (fresh.length) {
        const oldest = fresh.reduce((d, m) => (m.receivedAt < d ? m.receivedAt : d), fresh[0]!.receivedAt);
        const stale = await this.prisma.emailMessage.findMany({
          where: { accountId: account.id, folder: 'inbox', receivedAt: { gte: oldest } },
          select: { id: true, providerId: true },
        });
        const gone = stale.filter((s) => !ids.has(s.providerId)).map((s) => s.id);
        if (gone.length) await this.prisma.emailMessage.deleteMany({ where: { id: { in: gone } } });
      } else {
        await this.prisma.emailMessage.deleteMany({ where: { accountId: account.id, folder: 'inbox' } });
      }
      await this.prisma.emailAccount.update({
        where: { id: account.id },
        data: { lastSyncAt: new Date(), status: 'connected', lastError: null },
      });
      void this.prefetch(account);
    } catch (err) {
      const msg = (err as Error).message;
      this.log.warn(`Falha ao sincronizar ${account.address}: ${msg}`);
      await this.prisma.emailAccount
        .update({ where: { id: account.id }, data: { status: 'error', lastError: msg, lastCheckedAt: new Date() } })
        .catch(() => undefined);
    }
  }

  /** Descarrega já o corpo e as imagens das mensagens novas ("na receção", secção 11). */
  private async prefetch(account: EmailAccount) {
    const pending = await this.prisma.emailMessage.findMany({
      where: { accountId: account.id, bodyFetchedAt: null },
      orderBy: { receivedAt: 'desc' },
      take: PREFETCH_PER_SYNC,
    });
    if (!pending.length) return;
    await this.withProvider(account, async (p) => {
      for (const m of pending) {
        await this.loadBody(account, m, p).catch((e) =>
          this.log.warn(`Corpo de ${m.id} não descarregado: ${(e as Error).message}`),
        );
      }
    }).catch(() => undefined);
  }

  // ---------- Leitura ----------

  async list(
    userId: string,
    opts: { accountId?: string; unread?: boolean; starred?: boolean; q?: string; take?: number },
  ): Promise<{ messages: ListItem[]; accounts: { id: string; address: string; provider: string; status: string; lastError: string | null; lastSyncAt: Date | null; unread: number }[] }> {
    const where: Prisma.EmailMessageWhereInput = {
      folder: 'inbox',
      account: { userId },
      ...(opts.accountId ? { accountId: opts.accountId } : {}),
      ...(opts.unread ? { isRead: false } : {}),
      ...(opts.starred ? { isStarred: true } : {}),
      ...(opts.q
        ? {
            OR: [
              { subject: { contains: opts.q, mode: 'insensitive' } },
              { fromName: { contains: opts.q, mode: 'insensitive' } },
              { fromAddress: { contains: opts.q, mode: 'insensitive' } },
              { snippet: { contains: opts.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const rows = await this.prisma.emailMessage.findMany({
      where,
      orderBy: { receivedAt: 'desc' },
      take: Math.min(opts.take ?? 200, 500),
      include: { account: { select: { address: true, provider: true } } },
    });
    const accounts = await this.prisma.emailAccount.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
      select: { id: true, address: true, provider: true, status: true, lastError: true, lastSyncAt: true },
    });
    const unreadCounts = await this.prisma.emailMessage.groupBy({
      by: ['accountId'],
      where: { folder: 'inbox', isRead: false, account: { userId } },
      _count: { _all: true },
    });
    const unread = new Map(unreadCounts.map((u) => [u.accountId, u._count._all]));
    return {
      messages: rows.map((m) => ({
        id: m.id,
        accountId: m.accountId,
        accountAddress: m.account.address,
        provider: m.account.provider,
        fromName: m.fromName,
        fromAddress: m.fromAddress,
        subject: m.subject,
        snippet: m.snippet,
        receivedAt: m.receivedAt,
        isRead: m.isRead,
        isStarred: m.isStarred,
        hasAttachments: m.hasAttachments,
      })),
      accounts: accounts.map((a) => ({ ...a, unread: unread.get(a.id) ?? 0 })),
    };
  }

  private async own(userId: string, id: string) {
    const m = await this.prisma.emailMessage.findFirst({
      where: { id, account: { userId } },
      include: { account: true },
    });
    if (!m) throw new NotFoundException('Mensagem não encontrada.');
    return m;
  }

  /** Busca o corpo ao fornecedor, limpa o HTML e descarrega as imagens remotas. */
  private async loadBody(account: EmailAccount, m: EmailMessage, p?: MailProvider): Promise<EmailMessage> {
    const body = p ? await p.fetchBody(m.providerId) : await this.withProvider(account, (x) => x.fetchBody(m.providerId));
    let html: string;
    let remote: { hash: string; url: string }[] = [];
    if (body.html) ({ html, remote } = cleanHtml(body.html, body.inline));
    else html = textToHtml(body.text ?? '');

    await mapLimit(remote, 4, async ({ hash, url }) => {
      const exists = await this.prisma.remoteImage.findUnique({ where: { urlHash: hash }, select: { urlHash: true } });
      if (exists) return;
      const img = await downloadImage(url).catch(() => null);
      if (img) {
        await this.prisma.remoteImage
          .create({ data: { urlHash: hash, url, contentType: img.contentType, data: new Uint8Array(img.data) } })
          .catch(() => undefined);
      }
    });
    // Imagens que não foi possível descarregar (ou eram rastreadores) desaparecem.
    const have = new Set(
      (
        await this.prisma.remoteImage.findMany({
          where: { urlHash: { in: remote.map((r) => r.hash) } },
          select: { urlHash: true },
        })
      ).map((r) => r.urlHash),
    );
    html = html.replace(/<img[^>]*src="__CONNECTA_IMG__\/([0-9a-f]+)"[^>]*>/g, (tag, hash: string) =>
      have.has(hash) ? tag : '',
    );

    return this.prisma.emailMessage.update({
      where: { id: m.id },
      data: {
        bodyHtml: html,
        bodyText: body.text ?? null,
        bodyFetchedAt: new Date(),
        snippet: m.snippet || snippetOf(body.html, body.text),
        ...(body.hasAttachments ? { hasAttachments: true } : {}),
        ...(body.messageIdHeader ? { messageIdHeader: body.messageIdHeader } : {}),
        ...(body.references ? { references: body.references } : {}),
      },
    });
  }

  async get(userId: string, id: string) {
    const m0 = await this.own(userId, id);
    const m = m0.bodyFetchedAt ? m0 : await this.loadBody(m0.account, m0);
    if (!m.isRead) await this.act(userId, id, 'read').catch(() => undefined);
    return {
      id: m.id,
      accountId: m.accountId,
      accountAddress: m0.account.address,
      provider: m0.account.provider,
      fromName: m.fromName,
      fromAddress: m.fromAddress,
      to: m.toList as unknown as Address[],
      cc: m.ccList as unknown as Address[],
      subject: m.subject,
      receivedAt: m.receivedAt,
      isRead: true,
      isStarred: m.isStarred,
      hasAttachments: m.hasAttachments,
      html: m.bodyHtml ?? '',
    };
  }

  async image(hash: string) {
    return this.prisma.remoteImage.findUnique({ where: { urlHash: hash } });
  }

  // ---------- Organizar ----------

  async act(userId: string, id: string, action: Action): Promise<void> {
    const m = await this.own(userId, id);
    await this.withProvider(m.account, async (p) => {
      switch (action) {
        case 'read':
        case 'unread':
          await p.setRead(m.providerId, action === 'read');
          await this.prisma.emailMessage.update({ where: { id }, data: { isRead: action === 'read' } });
          break;
        case 'star':
        case 'unstar':
          await p.setStarred(m.providerId, action === 'star');
          await this.prisma.emailMessage.update({ where: { id }, data: { isStarred: action === 'star' } });
          break;
        case 'archive':
          await p.archive(m.providerId);
          await this.prisma.emailMessage.delete({ where: { id } });
          break;
        case 'trash':
          await p.trash(m.providerId);
          await this.prisma.emailMessage.delete({ where: { id } });
          break;
        default:
          throw new BadRequestException('Ação desconhecida.');
      }
    });
  }

  // ---------- Responder ----------

  async reply(
    userId: string,
    id: string,
    input: { text: unknown; replyAll: unknown; to?: unknown; cc?: unknown },
  ): Promise<void> {
    const text = typeof input.text === 'string' ? input.text.trim() : '';
    if (!text) throw new BadRequestException('Escreva a resposta antes de enviar.');
    const m0 = await this.own(userId, id);
    const m = m0.bodyFetchedAt ? m0 : await this.loadBody(m0.account, m0);
    const me = m0.account.address.toLowerCase();
    const parseList = (v: unknown): Address[] | null =>
      typeof v === 'string'
        ? v
            .split(/[,;]/)
            .map((s) => s.trim().toLowerCase())
            .filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s))
            .map((address) => ({ address }))
        : null;

    const origTo = (m.toList as unknown as Address[]) ?? [];
    const origCc = (m.ccList as unknown as Address[]) ?? [];
    let to: Address[] = m.fromAddress ? [{ address: m.fromAddress, name: m.fromName ?? undefined }] : [];
    let cc: Address[] = [];
    if (input.replyAll === true) {
      const seen = new Set([me, ...to.map((a) => a.address)]);
      cc = [...origTo, ...origCc].filter((a) => !seen.has(a.address) && (seen.add(a.address), true));
    }
    to = parseList(input.to) ?? to;
    cc = parseList(input.cc) ?? cc;
    if (!to.length) throw new BadRequestException('Indique pelo menos um destinatário.');

    const subject = /^(re|res|ans):/i.test(m.subject) ? m.subject : `Re: ${m.subject}`;
    const when = m.receivedAt.toLocaleString('pt-PT', { timeZone: 'Europe/Lisbon' });
    const who = m.fromName ? `${m.fromName} <${m.fromAddress}>` : (m.fromAddress ?? '');
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const original = (m.bodyHtml ?? '').replace(/src="__CONNECTA_IMG__\/[0-9a-f]+"/g, 'src=""');
    const html =
      `<div style="white-space:pre-wrap">${esc(text)}</div><br>` +
      `<div>Em ${esc(when)}, ${esc(who)} escreveu:</div>` +
      `<blockquote style="margin:0 0 0 .8ex;border-left:1px solid #ccc;padding-left:1ex">${original}</blockquote>`;
    const quotedText = (m.bodyText ?? snippetOf(m.bodyHtml ?? '', undefined))
      .split('\n')
      .map((l) => `> ${l}`)
      .join('\n');

    const reply: OutgoingReply = {
      from: { address: m0.account.address, name: m0.account.displayName ?? undefined },
      to,
      cc,
      subject,
      text: `${text}\n\nEm ${when}, ${who} escreveu:\n${quotedText}`,
      html,
      inReplyTo: m.messageIdHeader ?? undefined,
      references: [m.references, m.messageIdHeader].filter(Boolean).join(' ') || undefined,
    };
    // Para o Graph, o texto vai sem citação (o próprio Graph acrescenta-a).
    if (m0.account.provider === 'microsoft') reply.text = text;
    await this.withProvider(m0.account, (p) => p.sendReply(m.providerId, m.threadId, reply));
  }
}
