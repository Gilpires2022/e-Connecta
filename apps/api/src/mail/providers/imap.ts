import { ImapFlow, ListResponse, MessageStructureObject } from 'imapflow';
import { simpleParser } from 'mailparser';
import nodemailer from 'nodemailer';
import { explainMailError } from '../../accounts/imap-smtp';
import {
  AttachmentData,
  AttachmentInfo,
  buildMime,
  FetchedBody,
  Folder,
  MailOptions,
  MailProvider,
  MAX_INLINE_BYTES,
  SyncedMessage,
} from '../types';

export interface ImapSettings {
  imapHost: string;
  imapPort: number;
  smtpHost: string;
  smtpPort: number;
  smtpSecurity: 'ssl-tls' | 'starttls';
  username: string;
  password: string;
}

const INBOX = 'INBOX';

type SpecialUse = '\\Archive' | '\\Trash' | '\\Sent' | '\\Junk' | '\\Drafts';

/** Pastas especiais e os nomes habituais quando o servidor não as marca. */
const SPECIAL: Record<Exclude<Folder, 'inbox'>, { use: SpecialUse; names: string[] }> = {
  drafts: { use: '\\Drafts', names: ['Drafts', 'Rascunhos'] },
  archive: { use: '\\Archive', names: ['Archive', 'Arquivo'] },
  sent: { use: '\\Sent', names: ['Sent', 'Enviados', 'Sent Items', 'Sent Messages'] },
  junk: { use: '\\Junk', names: ['Junk', 'Spam', 'Lixo Eletrónico', 'Junk E-mail'] },
  trash: { use: '\\Trash', names: ['Trash', 'Lixo', 'Deleted Items', 'Deleted Messages'] },
};

function hasAttachment(s: MessageStructureObject | undefined): boolean {
  if (!s) return false;
  if (s.disposition === 'attachment') return true;
  return (s.childNodes ?? []).some(hasAttachment);
}

/** providerId = "<pasta>:<uidValidity>:<uid>" (a pasta pode ser INBOX, INBOX.Sent, …). */
function parseId(id: string): { uid: number; path: string } {
  const parts = id.split(':');
  const uid = Number(parts.pop());
  parts.pop();
  const path = parts.join(':') || INBOX;
  if (!uid) throw new Error('Identificador IMAP inválido.');
  return { uid, path };
}

export class ImapProvider implements MailProvider {
  private client: ImapFlow | null = null;

  constructor(private readonly s: ImapSettings) {}

  private async open(): Promise<ImapFlow> {
    if (this.client?.usable) return this.client;
    // O servidor do alojamento às vezes demora a aceitar a ligação: tenta até 3 vezes antes de desistir.
    let lastErr: unknown;
    for (let attempt = 1; attempt <= 3; attempt++) {
      const client = new ImapFlow({
        host: this.s.imapHost,
        port: this.s.imapPort,
        secure: true,
        auth: { user: this.s.username, pass: this.s.password },
        logger: false,
        tls: { rejectUnauthorized: true },
        connectionTimeout: 30000,
        greetingTimeout: 30000,
      });
      client.on('error', () => undefined);
      try {
        await client.connect();
        this.client = client;
        return client;
      } catch (err) {
        lastErr = err;
        const e = err as { authenticationFailed?: boolean; code?: string };
        // Palavra-passe errada ou certificado inválido: tentar de novo não adianta.
        if (e.authenticationFailed || /CERT|ALTNAME|SELF_SIGNED/.test(e.code ?? '')) break;
        if (attempt < 3) await new Promise((r) => setTimeout(r, attempt * 3000));
      }
    }
    throw new Error(`IMAP: ${explainMailError(lastErr, this.s.imapHost)}`);
  }

  async close() {
    await this.client?.logout().catch(() => undefined);
    this.client = null;
  }

  async listFolder(folder: Folder, limit: number): Promise<SyncedMessage[]> {
    const path =
      folder === 'inbox'
        ? INBOX
        : await this.findSpecial(SPECIAL[folder].use, SPECIAL[folder].names);
    if (!path) return [];
    const c = await this.open();
    const box = await c.mailboxOpen(path, { readOnly: true });
    if (!box.exists) return [];
    const from = Math.max(1, box.exists - limit + 1);
    const out: SyncedMessage[] = [];
    for await (const m of c.fetch(`${from}:*`, {
      uid: true,
      envelope: true,
      flags: true,
      internalDate: true,
      bodyStructure: true,
    })) {
      const e = m.envelope;
      const sender = e?.from?.[0];
      out.push({
        providerId: `${path}:${box.uidValidity}:${m.uid}`,
        fromName: sender?.name || undefined,
        fromAddress: sender?.address?.toLowerCase(),
        to: (e?.to ?? [])
          .filter((a) => a.address)
          .map((a) => ({ name: a.name || undefined, address: a.address!.toLowerCase() })),
        cc: (e?.cc ?? [])
          .filter((a) => a.address)
          .map((a) => ({ name: a.name || undefined, address: a.address!.toLowerCase() })),
        subject: e?.subject ?? '',
        snippet: '',
        receivedAt: new Date(
          (m.internalDate as Date | string | undefined) ?? e?.date ?? Date.now(),
        ),
        isRead: m.flags?.has('\\Seen') ?? false,
        isStarred: m.flags?.has('\\Flagged') ?? false,
        hasAttachments: hasAttachment(m.bodyStructure),
        messageIdHeader: e?.messageId,
      });
    }
    return out;
  }

  private async source(providerId: string) {
    const { uid, path } = parseId(providerId);
    const c = await this.open();
    await c.mailboxOpen(path, { readOnly: true });
    const msg = await c.fetchOne(String(uid), { source: true }, { uid: true });
    if (!msg || !msg.source) throw new Error('A mensagem já não existe no servidor.');
    return simpleParser(msg.source);
  }

  async fetchBody(providerId: string): Promise<FetchedBody> {
    const parsed = await this.source(providerId);
    const isInlineImage = (a: (typeof parsed.attachments)[number]) =>
      Boolean(a.contentId) &&
      a.contentType.startsWith('image/') &&
      a.contentDisposition !== 'attachment';
    const inline = parsed.attachments
      .filter((a) => isInlineImage(a) && a.size <= MAX_INLINE_BYTES)
      .map((a) => ({
        cid: a.contentId!.replace(/[<>]/g, ''),
        dataUri: `data:${a.contentType};base64,${a.content.toString('base64')}`,
      }));
    const refs = parsed.references;
    return {
      html: parsed.html || undefined,
      text: parsed.text || undefined,
      inline,
      // O id de cada anexo é a sua posição na mensagem (estável enquanto a mensagem existir).
      attachments: parsed.attachments
        .map((a, idx) => ({ a, idx }))
        .filter(({ a }) => !isInlineImage(a))
        .map(({ a, idx }): AttachmentInfo => ({
          id: String(idx),
          filename: a.filename || 'anexo',
          contentType: a.contentType,
          size: a.size,
        })),
      messageIdHeader: parsed.messageId,
      references: Array.isArray(refs) ? refs.join(' ') : refs,
    };
  }

  async downloadAttachment(providerId: string, attId: string): Promise<AttachmentData> {
    const parsed = await this.source(providerId);
    const a = parsed.attachments[Number(attId)];
    if (!a) throw new Error('Anexo não encontrado.');
    return { filename: a.filename || 'anexo', contentType: a.contentType, data: a.content };
  }

  private async flags(providerId: string, flag: string, on: boolean) {
    const { uid, path } = parseId(providerId);
    const c = await this.open();
    await c.mailboxOpen(path);
    if (on) await c.messageFlagsAdd(String(uid), [flag], { uid: true });
    else await c.messageFlagsRemove(String(uid), [flag], { uid: true });
  }

  setRead(id: string, read: boolean) {
    return this.flags(id, '\\Seen', read);
  }

  setStarred(id: string, starred: boolean) {
    return this.flags(id, '\\Flagged', starred);
  }

  /** Encontra a pasta especial (sem a criar). */
  private async findSpecial(use: SpecialUse, names: string[]): Promise<string | null> {
    const c = await this.open();
    const boxes: ListResponse[] = await c.list();
    const found =
      boxes.find((b) => b.specialUse === use) ??
      boxes.find((b) => names.some((n) => b.name.toLowerCase() === n.toLowerCase()));
    return found?.path ?? null;
  }

  /** Encontra (ou cria) a pasta especial. */
  private async special(use: SpecialUse, names: string[]): Promise<string> {
    const existing = await this.findSpecial(use, names);
    if (existing) return existing;
    const c = await this.open();
    const boxes: ListResponse[] = await c.list();
    const inbox = boxes.find((b) => b.path.toUpperCase() === INBOX);
    const prefix =
      inbox?.delimiter && boxes.some((b) => b.path.startsWith(`INBOX${inbox.delimiter}`))
        ? `INBOX${inbox.delimiter}`
        : '';
    const path = `${prefix}${names[0]}`;
    await c.mailboxCreate(path);
    return path;
  }

  private async moveTo(providerId: string, target: string) {
    const { uid, path } = parseId(providerId);
    const c = await this.open();
    await c.mailboxOpen(path);
    await c.messageMove(String(uid), target, { uid: true });
  }

  async archive(id: string) {
    await this.moveTo(id, await this.special(SPECIAL.archive.use, SPECIAL.archive.names));
  }

  async trash(id: string) {
    await this.moveTo(id, await this.special(SPECIAL.trash.use, SPECIAL.trash.names));
  }

  /** Devolve à caixa de entrada (do lixo eletrónico ou dos eliminados). */
  async restore(id: string) {
    await this.moveTo(id, INBOX);
  }

  async raw(providerId: string): Promise<Buffer> {
    const { uid, path } = parseId(providerId);
    const c = await this.open();
    await c.mailboxOpen(path, { readOnly: true });
    const msg = await c.fetchOne(String(uid), { source: true }, { uid: true });
    if (!msg || !msg.source) throw new Error('A mensagem já não existe no servidor.');
    return msg.source;
  }

  /** Guarda em Rascunhos (marcada como rascunho e lida). */
  async saveDraft(mail: MailOptions): Promise<string> {
    const raw = await buildMime(mail, true);
    const box = await this.special(SPECIAL.drafts.use, SPECIAL.drafts.names);
    const c = await this.open();
    const r = await c.append(box, raw, ['\\Draft', '\\Seen']);
    return r && r.uid && r.uidValidity ? `${box}:${r.uidValidity}:${r.uid}` : '';
  }

  /** Apaga a versão anterior do rascunho (só rascunhos: confirma a marca \\Draft). */
  async deleteDraft(providerId: string) {
    const { uid, path } = parseId(providerId);
    const c = await this.open();
    await c.mailboxOpen(path);
    const msg = await c.fetchOne(String(uid), { flags: true }, { uid: true });
    if (!msg || !msg.flags?.has('\\Draft')) return;
    await c.messageDelete(String(uid), { uid: true });
  }

  /** Limite típico dos alojamentos cPanel. */
  readonly maxSendBytes = 25 * 1024 * 1024;

  async send(mail: MailOptions) {
    const transport = nodemailer.createTransport({
      host: this.s.smtpHost,
      port: this.s.smtpPort,
      secure: this.s.smtpSecurity === 'ssl-tls',
      requireTLS: this.s.smtpSecurity === 'starttls',
      auth: { user: this.s.username, pass: this.s.password },
      tls: { rejectUnauthorized: true },
    });
    try {
      await transport.sendMail(mail);
    } catch (err) {
      throw new Error(`SMTP: ${explainMailError(err, this.s.smtpHost)}`, { cause: err });
    } finally {
      transport.close();
    }
    // Guardar uma cópia em "Enviados", como faria o webmail (com Bcc, só visível para si).
    try {
      const raw = await buildMime(mail, true);
      const sent = await this.special(SPECIAL.sent.use, SPECIAL.sent.names);
      const c = await this.open();
      await c.append(sent, raw, ['\\Seen']);
    } catch {
      // A mensagem já foi enviada; não falhar só por causa da cópia.
    }
  }
}
