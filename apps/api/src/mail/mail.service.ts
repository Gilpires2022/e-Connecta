import { createHash } from 'node:crypto';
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
import { cleanComposeHtml, cleanHtml, composeHtmlToText, snippetOf, textToHtml } from './html';
import { downloadImage } from './images';
import { searchBody, terms } from './search';
import { buildZip } from './zip';
import { applyDelta, pruneFolder, upsertMessages } from './message-store';
import { isDeltaProvider, type DeltaProvider } from './providers/delta';
import { SyncQueueService } from './queue/sync-queue.service';
import { SyncStateService } from './queue/sync-state.service';
import { FULL_KEY, HISTORY_KEY, needsFullSync } from './sync-policy';
import { isNetworkError, networkMessage, resetNetwork } from './network';
import { GmailProvider } from './providers/gmail';
import { GraphProvider } from './providers/graph';
import { ImapProvider } from './providers/imap';
import { SignaturesService, signatureHtml } from './signatures.service';
import {
  Address,
  AttachmentData,
  AttachmentInfo,
  Folder,
  FOLDERS,
  MailOptions,
  MailProvider,
  mapLimit,
  SyncedMessage,
} from './types';

/** Quantas mensagens da caixa de entrada sincronizar por conta. */
const SYNC_LIMIT = 150;
/** De quanto em quanto tempo sincronizar sozinho. */
const SYNC_EVERY_MS = 3 * 60 * 1000;
/** De quanto em quanto tempo confirmar que todas as contas (incluindo as novas) têm agendamento. */
const RECONCILE_EVERY_MS = 10 * 60 * 1000;
/** Se o Redis não responder neste tempo, sincroniza-se diretamente. */
const QUEUE_TIMEOUT_MS = 3000;
/** Quantas mensagens novas descarregar logo (corpo e imagens) em cada sincronização. */
const PREFETCH_PER_SYNC = 25;
/** Quantas mensagens sincronizar nas outras pastas (enviados, lixo eletrónico, eliminados). */
const OTHER_FOLDER_LIMIT = 60;
/** Tamanho máximo de cada ficheiro anexado. */
const MAX_UPLOAD = 20 * 1024 * 1024;

type Action = 'read' | 'unread' | 'star' | 'unstar' | 'archive' | 'trash' | 'restore';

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
  folder: string;
  /** Primeiro destinatário (para mostrar "Para:" nos Enviados). */
  toFirst: string | null;
}

interface DeliverExtra {
  to: Address[];
  cc: Address[];
  subject: string;
  quoteHtml?: string;
  quoteText?: string;
  inReplyTo?: string;
  references?: string;
  threadId?: string | null;
  forwarded?: AttachmentData[];
}

@Injectable()
export class MailService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Mail');
  private timer?: NodeJS.Timeout;
  private syncing = new Map<string, Promise<void>>();
  /** Falhas de ligação seguidas por conta (para não mostrar erro por uma falha isolada). */
  private failures = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: AccountsService,
    private readonly signatures: SignaturesService,
    private readonly syncState: SyncStateService,
    private readonly queue: SyncQueueService,
  ) {}

  private heartbeat?: NodeJS.Timeout;
  private retry?: NodeJS.Timeout;

  onModuleInit() {
    resetNetwork();
    // O worker sincroniza uma conta de cada vez; os agendamentos (3 em 3 minutos) ficam no Redis.
    this.queue.start((job) => this.runJob(job.accountId));
    setTimeout(() => void this.scheduleAll(true), 5000);
    this.timer = setInterval(() => void this.scheduleAll(false), RECONCILE_EVERY_MS);

    // Deteta quando o PC acorda (o relógio "salta"): renova a rede e sincroniza logo.
    let last = Date.now();
    this.heartbeat = setInterval(() => {
      const now = Date.now();
      if (now - last > 90_000) {
        this.log.log(
          `O computador acordou (parado ${Math.round((now - last) / 60000)} min). A renovar ligações.`,
        );
        resetNetwork();
        this.scheduleRetry(15_000);
      }
      last = now;
    }, 30_000);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    if (this.heartbeat) clearInterval(this.heartbeat);
    if (this.retry) clearTimeout(this.retry);
  }

  /** Nova tentativa em breve (sem acumular várias). */
  private scheduleRetry(ms: number) {
    if (this.retry) clearTimeout(this.retry);
    this.retry = setTimeout(() => {
      this.retry = undefined;
      void this.enqueueAll().catch(() => undefined);
    }, ms);
  }

  // ---------- Fila (BullMQ) ----------

  /** Corre no worker: sincroniza uma conta. Se a conta já não existe, retira o agendamento. */
  private async runJob(accountId: string): Promise<void> {
    const account = await this.prisma.emailAccount.findUnique({ where: { id: accountId } });
    if (!account) {
      await this.queue.unschedule(accountId).catch(() => undefined);
      return;
    }
    await this.syncAccount(account);
  }

  /** Garante um agendamento por conta; com syncNow, pede também uma sincronização imediata. */
  private async scheduleAll(syncNow: boolean): Promise<void> {
    try {
      const list = await this.prisma.emailAccount.findMany({ select: { id: true } });
      await this.withTimeout(
        Promise.all(
          list.map(async (a) => {
            await this.queue.schedule(a.id, SYNC_EVERY_MS);
            if (syncNow) await this.queue.enqueue(a.id, 'agendado');
          }),
        ),
      );
    } catch (err) {
      this.log.warn(`Fila indisponível (${(err as Error).message}). A sincronizar diretamente.`);
      void this.syncAll().catch(() => undefined);
    }
  }

  private async enqueueAll(): Promise<void> {
    const list = await this.prisma.emailAccount.findMany({ select: { id: true } });
    await Promise.all(list.map((a) => this.enqueue(a.id)));
  }

  /** Pede a sincronização pela fila; sem Redis, sincroniza diretamente. Nunca lança erro. */
  private async enqueue(accountId: string): Promise<void> {
    try {
      await this.withTimeout(this.queue.enqueue(accountId, 'manual'));
    } catch (err) {
      this.log.warn(`Fila indisponível (${(err as Error).message}). A sincronizar diretamente.`);
      try {
        const account = await this.prisma.emailAccount.findUnique({ where: { id: accountId } });
        if (account) await this.syncAccount(account);
      } catch {
        // O estado da conta já fica registado dentro de doSync.
      }
    }
  }

  private withTimeout<T>(p: Promise<T>): Promise<T> {
    let t: NodeJS.Timeout | undefined;
    return Promise.race([
      p,
      new Promise<never>((_, reject) => {
        t = setTimeout(() => reject(new Error('o Redis não respondeu')), QUEUE_TIMEOUT_MS);
      }),
    ]).finally(() => clearTimeout(t));
  }

  // ---------- Fornecedores ----------

  private provider(account: EmailAccount): MailProvider {
    if (account.provider === 'google')
      return new GmailProvider(() => this.accounts.accessToken(account));
    if (account.provider === 'microsoft')
      return new GraphProvider(() => this.accounts.accessToken(account));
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

  private async withProvider<T>(
    account: EmailAccount,
    fn: (p: MailProvider) => Promise<T>,
  ): Promise<T> {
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
      await this.withProvider(account, async (p) => {
        // Gmail: só o que mudou desde a última vez. Sem marca válida, lê a caixa toda.
        if (isDeltaProvider(p) && (await this.syncDelta(account, p))) return;
        await this.syncFull(account, p);
      });
      await this.prisma.emailAccount.update({
        where: { id: account.id },
        data: { lastSyncAt: new Date(), status: 'connected', lastError: null },
      });
      this.failures.delete(account.id);
      void this.prefetch(account);
    } catch (err) {
      const cause = (err as { cause?: { code?: string } }).cause?.code;
      this.log.warn(
        `Falha ao sincronizar ${account.address}: ${(err as Error).message}${cause ? ` (${cause})` : ''}`,
      );
      let msg = (err as Error).message;
      if (isNetworkError(err)) {
        // Falha de ligação passageira (servidor lento, PC acabou de acordar): tenta de novo em 1 minuto.
        resetNetwork();
        this.scheduleRetry(60_000);
        const n = (this.failures.get(account.id) ?? 0) + 1;
        this.failures.set(account.id, n);
        // Uma falha isolada não aparece como erro; só se continuar a falhar.
        if (n < 3) {
          await this.prisma.emailAccount
            .update({ where: { id: account.id }, data: { lastCheckedAt: new Date() } })
            .catch(() => undefined);
          return;
        }
        msg = networkMessage();
      }
      await this.prisma.emailAccount
        .update({
          where: { id: account.id },
          data: { status: 'error', lastError: msg, lastCheckedAt: new Date() },
        })
        .catch(() => undefined);
    }
  }

  /** Gmail: aplica só o que mudou. Devolve false se for preciso uma sincronização completa. */
  private async syncDelta(
    account: EmailAccount,
    p: MailProvider & DeltaProvider,
  ): Promise<boolean> {
    const [mark, full] = await Promise.all([
      this.syncState.get(account.id, HISTORY_KEY),
      this.syncState.get(account.id, FULL_KEY),
    ]);
    if (
      !mark?.historyId ||
      needsFullSync({ historyId: mark.historyId, lastFullAt: full?.updatedAt }, new Date())
    ) {
      return false;
    }
    const r = await p.readDelta(mark.historyId);
    if (!r.ok) {
      this.log.log(`${account.address}: histórico (${r.reason}); a fazer sincronização completa.`);
      return false;
    }
    const n = await applyDelta(this.prisma, account.id, r);
    // A marca só avança depois de aplicar com sucesso: um erro repete o mesmo delta (é idempotente).
    await this.syncState.save(account.id, HISTORY_KEY, { historyId: r.historyId });
    if (n.upserted || n.removed) {
      this.log.log(`${account.address}: ${n.upserted} alteradas, ${n.removed} apagadas.`);
    }
    return true;
  }

  /** Lê as pastas todas e tira o que já lá não está. No Gmail, guarda as marcas do delta. */
  private async syncFull(account: EmailAccount, p: MailProvider): Promise<void> {
    // Ler ANTES de listar: o que mudar durante a listagem volta no delta seguinte.
    const startId = isDeltaProvider(p) ? await p.currentHistoryId() : null;
    let complete = true;
    for (const folder of FOLDERS) {
      let fresh: SyncedMessage[];
      try {
        fresh = await p.listFolder(folder, folder === 'inbox' ? SYNC_LIMIT : OTHER_FOLDER_LIMIT);
      } catch (err) {
        // A caixa de entrada é essencial; nas outras pastas um erro não pára a conta inteira.
        if (folder === 'inbox' || isNetworkError(err)) throw err;
        this.log.warn(
          `Pasta ${folder} de ${account.address} não sincronizada: ${(err as Error).message}`,
        );
        complete = false;
        continue;
      }
      await upsertMessages(this.prisma, account.id, folder, fresh);
      await pruneFolder(this.prisma, account.id, folder, fresh);
    }
    // Com uma pasta por ler, não se marca: a próxima volta repete a completa.
    if (startId && complete) {
      await this.syncState.clear(account.id);
      await this.syncState.save(account.id, HISTORY_KEY, { historyId: startId });
      await this.syncState.save(account.id, FULL_KEY, { historyId: startId });
    }
  }

  /** Descarrega já o corpo e as imagens das mensagens novas ("na receção", secção 11). */
  private async prefetch(account: EmailAccount) {
    const pending = await this.prisma.emailMessage.findMany({
      // O lixo eletrónico nunca é descarregado sozinho (pode ter rastreadores ou burlas).
      where: { accountId: account.id, bodyFetchedAt: null, folder: { not: 'junk' } },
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
    opts: {
      folder?: Folder;
      accountId?: string;
      unread?: boolean;
      starred?: boolean;
      q?: string;
      take?: number;
      /** Pesquisar em todas as pastas (não só na pasta aberta). */
      allFolders?: boolean;
      attachments?: boolean;
      /** Só mensagens dos últimos N dias. */
      days?: number;
    },
  ): Promise<{
    messages: ListItem[];
    accounts: {
      id: string;
      address: string;
      provider: string;
      status: string;
      lastError: string | null;
      lastSyncAt: Date | null;
      unread: number;
    }[];
    folders: Record<string, number>;
  }> {
    // Pesquisa: cada palavra tem de aparecer no assunto, nas pessoas, na pré-visualização ou no texto.
    const words = opts.q ? terms(opts.q) : [];
    const searchAll = words.length > 0 && opts.allFolders;
    const where: Prisma.EmailMessageWhereInput = {
      account: { userId },
      ...(searchAll ? {} : { folder: opts.folder ?? 'inbox' }),
      ...(opts.accountId ? { accountId: opts.accountId } : {}),
      ...(opts.unread ? { isRead: false } : {}),
      ...(opts.starred ? { isStarred: true } : {}),
      ...(opts.attachments ? { hasAttachments: true } : {}),
      ...(opts.days ? { receivedAt: { gte: new Date(Date.now() - opts.days * 86_400_000) } } : {}),
      ...(words.length
        ? {
            AND: words.map((w) => ({
              OR: [{ searchHead: { contains: w } }, { searchBody: { contains: w } }],
            })),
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
      select: {
        id: true,
        address: true,
        provider: true,
        status: true,
        lastError: true,
        lastSyncAt: true,
      },
    });
    const unreadCounts = await this.prisma.emailMessage.groupBy({
      by: ['accountId'],
      where: { folder: 'inbox', isRead: false, account: { userId } },
      _count: { _all: true },
    });
    const unread = new Map(unreadCounts.map((u) => [u.accountId, u._count._all]));
    // Não lidas por pasta (para os números ao lado de cada pasta).
    const folderCounts = await this.prisma.emailMessage.groupBy({
      by: ['folder'],
      where: {
        isRead: false,
        account: { userId },
        ...(opts.accountId ? { accountId: opts.accountId } : {}),
      },
      _count: { _all: true },
    });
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
        folder: m.folder,
        toFirst: (() => {
          const t = ((m.toList as unknown as Address[]) ?? [])[0];
          return t ? t.name || t.address : null;
        })(),
      })),
      accounts: accounts.map((a) => ({ ...a, unread: unread.get(a.id) ?? 0 })),
      folders: Object.fromEntries(folderCounts.map((f) => [f.folder, f._count._all])),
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
  private async loadBody(
    account: EmailAccount,
    m: EmailMessage,
    p?: MailProvider,
  ): Promise<EmailMessage> {
    const body = p
      ? await p.fetchBody(m.providerId)
      : await this.withProvider(account, (x) => x.fetchBody(m.providerId));
    let html: string;
    let remote: { hash: string; url: string }[] = [];
    if (body.html) ({ html, remote } = cleanHtml(body.html, body.inline));
    else html = textToHtml(body.text ?? '');

    // No lixo eletrónico não se descarrega nada de fora (podem ser rastreadores ou burlas).
    if (m.folder === 'junk') remote = [];
    await mapLimit(remote, 4, async ({ hash, url }) => {
      const exists = await this.prisma.remoteImage.findUnique({
        where: { urlHash: hash },
        select: { urlHash: true },
      });
      if (exists) return;
      const img = await downloadImage(url).catch(() => null);
      if (img) {
        await this.prisma.remoteImage
          .create({
            data: {
              urlHash: hash,
              url,
              contentType: img.contentType,
              data: new Uint8Array(img.data),
            },
          })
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
    html = html.replace(
      /<img[^>]*src="__CONNECTA_IMG__\/([0-9a-f]+)"[^>]*>/g,
      (tag, hash: string) => (have.has(hash) ? tag : ''),
    );

    // Imagens embutidas (base64) passam para a RemoteImage: o corpo fica leve.
    html = await this.inlineBase64Images(html);

    return this.prisma.emailMessage.update({
      where: { id: m.id },
      data: {
        bodyHtml: html,
        bodyText: body.text ?? null,
        bodyFetchedAt: new Date(),
        searchBody: searchBody(body.html, body.text),
        snippet: m.snippet || snippetOf(body.html, body.text),
        attachments: body.attachments as unknown as Prisma.InputJsonValue,
        ...(body.attachments.length ? { hasAttachments: true } : {}),
        ...(body.messageIdHeader ? { messageIdHeader: body.messageIdHeader } : {}),
        ...(body.references ? { references: body.references } : {}),
      },
    });
  }

  /** Troca imagens `data:image/...;base64,...` por referências à RemoteImage (deduplicadas por hash). */
  private async inlineBase64Images(html: string): Promise<string> {
    const re = /data:(image\/[a-zA-Z+.-]+);base64,([A-Za-z0-9+/=\s]+)/g;
    const found = new Map<string, string>(); // texto original -> hash
    for (const m of html.matchAll(re)) {
      const full = m[0];
      if (found.has(full)) continue;
      const data = Buffer.from(m[2]!.replace(/\s/g, ''), 'base64');
      if (!data.length) continue;
      const hash = createHash('sha256').update(data).digest('hex').slice(0, 40);
      try {
        await this.prisma.remoteImage.upsert({
          where: { urlHash: hash },
          create: {
            urlHash: hash,
            url: `embedded:${hash}`,
            contentType: m[1]!,
            data: new Uint8Array(data),
          },
          update: {},
        });
        found.set(full, hash);
      } catch {
        // Se falhar, a imagem fica como estava; o corpo da mensagem não se perde.
      }
    }
    for (const [full, hash] of found) {
      html = html.split(full).join(`__CONNECTA_IMG__/${hash}`);
    }
    return html;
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
      attachments: (m.attachments as unknown as AttachmentInfo[]) ?? [],
      folder: m.folder,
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
          await this.prisma.emailMessage.update({
            where: { id },
            data: { isRead: action === 'read' },
          });
          break;
        case 'star':
        case 'unstar':
          await p.setStarred(m.providerId, action === 'star');
          await this.prisma.emailMessage.update({
            where: { id },
            data: { isStarred: action === 'star' },
          });
          break;
        case 'archive':
          await p.archive(m.providerId);
          await this.prisma.emailMessage.delete({ where: { id } });
          break;
        case 'trash':
          await p.trash(m.providerId);
          await this.prisma.emailMessage.delete({ where: { id } });
          break;
        case 'restore':
          await p.restore(m.providerId, m.folder as Folder);
          await this.prisma.emailMessage.delete({ where: { id } });
          break;
        default:
          throw new BadRequestException('Ação desconhecida.');
      }
    });
  }

  // ---------- Anexos recebidos ----------

  async attachment(userId: string, id: string, attId: string): Promise<AttachmentData> {
    const m = await this.own(userId, id);
    const known = ((m.attachments as unknown as AttachmentInfo[]) ?? []).some(
      (a) => a.id === attId,
    );
    if (!known) throw new NotFoundException('Anexo não encontrado.');
    return this.withProvider(m.account, (p) => p.downloadAttachment(m.providerId, attId));
  }

  /** Todos os anexos da mensagem num .zip com o nome do assunto. */
  async attachmentsZip(userId: string, id: string): Promise<{ name: string; data: Buffer }> {
    const m = await this.own(userId, id);
    const list = (m.attachments as unknown as AttachmentInfo[]) ?? [];
    if (!list.length) throw new NotFoundException('Esta mensagem não tem anexos.');
    const files = await this.withProvider(m.account, async (p) => {
      const out: { name: string; data: Buffer }[] = [];
      for (const a of list) {
        const d = await p.downloadAttachment(m.providerId, a.id);
        out.push({ name: d.filename || a.filename, data: d.data });
      }
      return out;
    });
    const base =
      (m.subject || 'anexos')
        .replace(/[\\/:*?"<>|\r\n]/g, '_')
        .trim()
        .slice(0, 80) || 'anexos';
    return { name: `Anexos - ${base}.zip`, data: buildZip(files) };
  }

  // ---------- Ficheiros carregados para anexar ----------

  /**
   * Várias mensagens como ficheiros .eml prontos a anexar (reencaminhar como anexos, copiar/colar).
   * Devolve-as como "ficheiros carregados", tal como o botão Anexar.
   */
  async messagesAsUploads(userId: string, ids: unknown) {
    const list = Array.isArray(ids)
      ? ids.filter((x): x is string => typeof x === 'string').slice(0, 30)
      : [];
    if (!list.length) throw new BadRequestException('Escolha pelo menos uma mensagem.');
    await this.prisma.upload.deleteMany({
      where: { createdAt: { lt: new Date(Date.now() - 86_400_000) } },
    });
    const out: { id: string; filename: string; size: number; contentType: string }[] = [];
    const used = new Set<string>();
    for (const id of list) {
      const m = await this.own(userId, id);
      const data = await this.withProvider(m.account, (p) => p.raw(m.providerId));
      if (data.length > MAX_UPLOAD) {
        throw new BadRequestException(
          `"${m.subject || 'sem assunto'}" tem mais de 20 MB e não pode ser anexada.`,
        );
      }
      // Nome do ficheiro: o assunto, sem caracteres proibidos no Windows, sem repetir.
      const baseName =
        (m.subject || 'mensagem')
          .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
          .trim()
          .slice(0, 100) || 'mensagem';
      let name = `${baseName}.eml`;
      for (let n = 2; used.has(name.toLowerCase()); n++) name = `${baseName} (${n}).eml`;
      used.add(name.toLowerCase());
      const u = await this.prisma.upload.create({
        data: {
          userId,
          filename: name,
          contentType: 'message/rfc822',
          size: data.length,
          data: new Uint8Array(data),
        },
      });
      out.push({ id: u.id, filename: u.filename, size: u.size, contentType: u.contentType });
    }
    return { uploads: out };
  }

  async upload(userId: string, file: Express.Multer.File | undefined) {
    if (!file) throw new BadRequestException('Escolha um ficheiro.');
    if (file.size > MAX_UPLOAD)
      throw new BadRequestException('Cada ficheiro pode ter no máximo 20 MB.');
    // Limpa ficheiros esquecidos com mais de 1 dia.
    await this.prisma.upload.deleteMany({
      where: { createdAt: { lt: new Date(Date.now() - 86_400_000) } },
    });
    const u = await this.prisma.upload.create({
      data: {
        userId,
        filename: file.originalname.slice(0, 200) || 'anexo',
        contentType: file.mimetype || 'application/octet-stream',
        size: file.size,
        data: new Uint8Array(file.buffer),
      },
    });
    return { id: u.id, filename: u.filename, size: u.size, contentType: u.contentType };
  }

  async uploadImage(userId: string, id: string) {
    const u = await this.prisma.upload.findFirst({ where: { id, userId } });
    if (!u || !/^image\/(png|jpe?g|gif|webp)$/.test(u.contentType)) throw new NotFoundException();
    return u;
  }

  async removeUpload(userId: string, id: string) {
    await this.prisma.upload.deleteMany({ where: { id, userId } });
  }

  // ---------- Escrever, responder e reencaminhar ----------

  /** Contas de onde se pode enviar e a assinatura sugerida para cada uma. */
  async composeOptions(userId: string) {
    const signatures = await this.signatures.list(userId);
    const accounts = await this.prisma.emailAccount.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
      select: { id: true, address: true, provider: true, defaultSignatureId: true },
    });
    return { accounts, signatures };
  }

  /** lenient: nos rascunhos, endereços ainda incompletos são ignorados em vez de dar erro. */
  private parseList(v: unknown, lenient = false): Address[] {
    if (typeof v !== 'string') return [];
    const out: Address[] = [];
    for (const raw of v.split(/[,;\n]/)) {
      const s = raw.trim();
      if (!s) continue;
      const m = s.match(/<([^>]+)>/);
      const address = (m ? m[1]! : s).trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
        if (lenient) continue;
        throw new BadRequestException(`Endereço inválido: ${s}`);
      }
      out.push({ address });
    }
    return out;
  }

  /**
   * Monta e envia uma mensagem: texto + assinatura escolhida (com logótipos) + citação + anexos.
   * Usado por "Escrever", "Responder", "Responder a todos" e "Reencaminhar".
   */
  private async deliver(
    userId: string,
    account: EmailAccount,
    input: Record<string, unknown>,
    extra: DeliverExtra,
  ) {
    const { mail, attachments, used } = await this.buildMail(userId, account, input, extra, false);
    await this.withProvider(account, async (p) => {
      const total = attachments.reduce(
        (n, a) => n + ((a.content as Buffer | undefined)?.length ?? 0),
        0,
      );
      if (total * 1.37 > p.maxSendBytes) {
        throw new BadRequestException(
          `Os anexos são grandes demais para ${account.address} (máximo ~${Math.floor(p.maxSendBytes / 1.37 / 1024 / 1024)} MB).`,
        );
      }
      await p.send(mail, extra.threadId ?? null);
    });
    if (used.length) await this.prisma.upload.deleteMany({ where: { id: { in: used } } });
    // Já foi enviada: o rascunho guardado automaticamente deixa de ser preciso.
    await this.discardDraft(userId, input.discardDraft);
  }

  private async discardDraft(userId: string, ref: unknown) {
    const d = ref as { accountId?: unknown; providerId?: unknown } | undefined;
    if (!d || typeof d.providerId !== 'string' || !d.providerId) return;
    const acc = await this.ownAccount(userId, d.accountId).catch(() => null);
    if (!acc) return;
    await this.withProvider(acc, (p) => p.deleteDraft(d.providerId as string)).catch((e) =>
      this.log.warn(`Rascunho não apagado: ${(e as Error).message}`),
    );
    await this.prisma.emailMessage
      .deleteMany({ where: { accountId: acc.id, providerId: d.providerId } })
      .catch(() => undefined);
  }

  /** Monta a mensagem completa (para enviar ou para guardar como rascunho). */
  private async buildMail(
    userId: string,
    account: EmailAccount,
    input: Record<string, unknown>,
    extra: DeliverExtra,
    draft: boolean,
  ) {
    // O editor envia HTML (com imagens coladas); versões antigas enviavam só texto.
    const composed =
      typeof input.html === 'string' && input.html.trim() ? cleanComposeHtml(input.html) : null;
    const text = composed
      ? composeHtmlToText(composed.html)
      : typeof input.text === 'string'
        ? input.text.replace(/\r\n/g, '\n')
        : '';
    const bcc = this.parseList(input.bcc, draft);
    if (!draft) {
      if (!extra.to.length && !extra.cc.length && !bcc.length) {
        throw new BadRequestException('Indique pelo menos um destinatário.');
      }
      if (!extra.subject.trim()) throw new BadRequestException('Escreva um assunto.');
      if (!text.trim() && !composed?.uploadIds.length && !extra.quoteHtml)
        throw new BadRequestException('A mensagem está vazia.');
    }

    const sig = await this.signatures.forSending(userId, input.signatureId, input.signatureText);
    const uploadIds = Array.isArray(input.uploadIds)
      ? (input.uploadIds as unknown[]).filter((x): x is string => typeof x === 'string')
      : [];
    const uploads = uploadIds.length
      ? await this.prisma.upload.findMany({ where: { userId, id: { in: uploadIds } } })
      : [];
    // Imagens coladas no corpo: vão dentro da mensagem (cid), não como anexos à parte.
    const pasted = composed?.uploadIds.length
      ? await this.prisma.upload.findMany({ where: { userId, id: { in: composed.uploadIds } } })
      : [];

    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const sigHtml = sig
      ? signatureHtml(sig.text, sig.images, (id) => `cid:sig-${id}@connecta`)
      : '';
    const html =
      `<div style="font-family:Calibri,Arial,sans-serif;font-size:14px">` +
      (composed
        ? `<div>${composed.html}</div>`
        : `<div style="white-space:pre-wrap">${esc(text)}</div>`) +
      (sigHtml ? `<br>${sigHtml}` : '') +
      (extra.quoteHtml ? `<br>${extra.quoteHtml}` : '') +
      `</div>`;
    const plain = [text, sig ? `\n${sig.text}` : '', extra.quoteText ? `\n${extra.quoteText}` : '']
      .filter(Boolean)
      .join('\n');

    const attachments: NonNullable<MailOptions['attachments']> = [
      ...(sig?.files ?? []).map((f) => ({
        filename: f.filename,
        content: Buffer.from(f.data),
        contentType: f.contentType,
        cid: `sig-${f.id}@connecta`,
      })),
      ...pasted.map((u) => ({
        filename: u.filename,
        content: Buffer.from(u.data),
        contentType: u.contentType,
        cid: `up-${u.id}@connecta`,
      })),
      ...uploads.map((u) => ({
        filename: u.filename,
        content: Buffer.from(u.data),
        contentType: u.contentType,
      })),
      ...(extra.forwarded ?? []).map((a) => ({
        filename: a.filename,
        content: a.data,
        contentType: a.contentType,
      })),
    ];

    const mail: MailOptions = {
      from: { address: account.address, name: account.displayName ?? 'Gilberto Pires' },
      to: extra.to,
      cc: extra.cc.length ? extra.cc : undefined,
      bcc: bcc.length ? bcc : undefined,
      subject: extra.subject,
      text: plain,
      html,
      attachments,
      inReplyTo: extra.inReplyTo,
      references: extra.references,
    };
    const used = [...uploads, ...pasted].map((u) => u.id);
    return { mail, attachments, used };
  }

  private async ownAccount(userId: string, accountId: unknown): Promise<EmailAccount> {
    if (typeof accountId !== 'string')
      throw new BadRequestException('Escolha a conta de onde envia.');
    const a = await this.prisma.emailAccount.findFirst({ where: { id: accountId, userId } });
    if (!a) throw new BadRequestException('Conta de envio desconhecida.');
    return a;
  }

  /** Citação da mensagem original (imagens do e-Connecta retiradas). */
  private quote(m: EmailMessage, kind: 'reply' | 'forward') {
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const when = m.receivedAt.toLocaleString('pt-PT', { timeZone: 'Europe/Lisbon' });
    const who = m.fromName ? `${m.fromName} <${m.fromAddress}>` : (m.fromAddress ?? '');
    const body = (m.bodyHtml ?? '').replace(
      /<img[^>]*src="__CONNECTA_IMG__\/[0-9a-f]+"[^>]*>/g,
      '',
    );
    const fmt = (l: Address[]) =>
      l.map((a) => (a.name ? `${a.name} <${a.address}>` : a.address)).join(', ');
    const plainBody = m.bodyText ?? snippetOf(m.bodyHtml ?? '', undefined);
    if (kind === 'reply') {
      return {
        html:
          `<div>Em ${esc(when)}, ${esc(who)} escreveu:</div>` +
          `<blockquote style="margin:0 0 0 .8ex;border-left:1px solid #ccc;padding-left:1ex">${body}</blockquote>`,
        text: `Em ${when}, ${who} escreveu:\n${plainBody
          .split('\n')
          .map((l) => `> ${l}`)
          .join('\n')}`,
      };
    }
    const head = [
      '---------- Mensagem reencaminhada ----------',
      `De: ${who}`,
      `Data: ${when}`,
      `Assunto: ${m.subject}`,
      `Para: ${fmt(m.toList as unknown as Address[])}`,
      ...((m.ccList as unknown as Address[]).length
        ? [`Cc: ${fmt(m.ccList as unknown as Address[])}`]
        : []),
    ];
    return {
      html: `<div>${head.map(esc).join('<br>')}</div><br>${body}`,
      text: `${head.join('\n')}\n\n${plainBody}`,
    };
  }

  async send(userId: string, input: Record<string, unknown>) {
    const account = await this.ownAccount(userId, input.accountId);
    await this.deliver(userId, account, input, {
      to: this.parseList(input.to),
      cc: this.parseList(input.cc),
      subject: typeof input.subject === 'string' ? input.subject : '',
    });
  }

  /**
   * Guarda uma mensagem escrita e ainda não enviada na pasta Rascunhos da conta.
   * input.kind: 'new' | 'reply' | 'all' | 'forward'; input.originalId: a mensagem respondida/reencaminhada;
   * input.replace: { accountId, providerId } do rascunho guardado antes (é substituído pelo novo).
   */
  async saveDraft(userId: string, input: Record<string, unknown>) {
    const account = await this.ownAccount(userId, input.accountId);
    const kind =
      input.kind === 'reply' || input.kind === 'all' || input.kind === 'forward'
        ? input.kind
        : 'new';
    let extra: DeliverExtra = {
      to: this.parseList(input.to, true),
      cc: this.parseList(input.cc, true),
      subject: typeof input.subject === 'string' ? input.subject : '',
    };
    if (kind !== 'new' && typeof input.originalId === 'string') {
      const m0 = await this.own(userId, input.originalId);
      const m = m0.bodyFetchedAt ? m0 : await this.loadBody(m0.account, m0);
      if (kind === 'forward') {
        const q = this.quote(m, 'forward');
        const atts =
          input.includeAttachments !== false
            ? ((m.attachments as unknown as AttachmentInfo[]) ?? [])
            : [];
        const forwarded = atts.length
          ? await this.withProvider(m0.account, async (p) => {
              const out: AttachmentData[] = [];
              for (const a of atts) out.push(await p.downloadAttachment(m.providerId, a.id));
              return out;
            })
          : [];
        extra = { ...extra, quoteHtml: q.html, quoteText: q.text, forwarded };
      } else {
        const q = this.quote(m, 'reply');
        extra = {
          ...extra,
          quoteHtml: q.html,
          quoteText: q.text,
          inReplyTo: m.messageIdHeader ?? undefined,
          references: [m.references, m.messageIdHeader].filter(Boolean).join(' ') || undefined,
          threadId: account.id === m0.accountId ? m.threadId : null,
        };
      }
    }
    const { mail } = await this.buildMail(userId, account, input, extra, true);
    const providerId = await this.withProvider(account, (p) =>
      p.saveDraft(mail, extra.threadId ?? null),
    );

    // Apaga a versão anterior deste mesmo rascunho (guardada há pouco pelo e-Connecta).
    const old = input.replace as { providerId?: unknown } | undefined;
    if (old?.providerId !== providerId) await this.discardDraft(userId, old);
    // Atualiza a pasta Rascunhos no e-Connecta.
    void this.enqueue(account.id);
    return { accountId: account.id, providerId };
  }

  async reply(userId: string, id: string, input: Record<string, unknown>) {
    const m0 = await this.own(userId, id);
    const m = m0.bodyFetchedAt ? m0 : await this.loadBody(m0.account, m0);
    const account = input.accountId ? await this.ownAccount(userId, input.accountId) : m0.account;
    const q = this.quote(m, 'reply');
    await this.deliver(userId, account, input, {
      to: this.parseList(input.to),
      cc: this.parseList(input.cc),
      subject: /^(re|res|ans):/i.test(m.subject) ? m.subject : `Re: ${m.subject}`,
      quoteHtml: q.html,
      quoteText: q.text,
      inReplyTo: m.messageIdHeader ?? undefined,
      references: [m.references, m.messageIdHeader].filter(Boolean).join(' ') || undefined,
      // O fio do Gmail só se mantém se a resposta sair da mesma conta.
      threadId: account.id === m0.accountId ? m.threadId : null,
    });
  }

  async forward(userId: string, id: string, input: Record<string, unknown>) {
    const m0 = await this.own(userId, id);
    const m = m0.bodyFetchedAt ? m0 : await this.loadBody(m0.account, m0);
    const account = input.accountId ? await this.ownAccount(userId, input.accountId) : m0.account;
    const q = this.quote(m, 'forward');
    const keep = input.includeAttachments !== false;
    const atts = keep ? ((m.attachments as unknown as AttachmentInfo[]) ?? []) : [];
    const forwarded = await this.withProvider(m0.account, async (p) => {
      const out: AttachmentData[] = [];
      for (const a of atts) out.push(await p.downloadAttachment(m.providerId, a.id));
      return out;
    });
    await this.deliver(userId, account, input, {
      to: this.parseList(input.to),
      cc: this.parseList(input.cc),
      subject: /^(fwd?|enc|rv):/i.test(m.subject) ? m.subject : `Fwd: ${m.subject}`,
      quoteHtml: q.html,
      quoteText: q.text,
      forwarded,
    });
  }
}
