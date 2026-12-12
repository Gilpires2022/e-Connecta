import type Mail from 'nodemailer/lib/mailer';

export type MailOptions = Mail.Options;

/** Gera o ficheiro MIME, mantendo o cabeçalho Bcc (Gmail e Microsoft precisam dele para enviar). */
export async function buildMime(mail: MailOptions, keepBcc: boolean): Promise<Buffer> {
  const { default: MailComposer } = await import('nodemailer/lib/mail-composer');
  const node = new MailComposer(mail).compile();
  (node as unknown as { keepBcc: boolean }).keepBcc = keepBcc;
  return node.build();
}

/** Pastas que o e-Connecta mostra (unificadas entre todas as contas). */
export type Folder = 'inbox' | 'drafts' | 'sent' | 'archive' | 'junk' | 'trash';
export const FOLDERS: Folder[] = ['inbox', 'drafts', 'sent', 'archive', 'junk', 'trash'];

export interface Address {
  name?: string;
  address: string;
}

/** Cabeçalho de uma mensagem tal como vem do fornecedor, antes de ir para a base de dados. */
export interface SyncedMessage {
  providerId: string;
  threadId?: string;
  fromName?: string;
  fromAddress?: string;
  to: Address[];
  cc: Address[];
  subject: string;
  snippet: string;
  receivedAt: Date;
  isRead: boolean;
  isStarred: boolean;
  hasAttachments: boolean;
  messageIdHeader?: string;
  references?: string;
}

/** Imagem incorporada (cid:) já convertida em data URI. */
export interface InlineImage {
  cid: string;
  dataUri: string;
}

/** Anexo de uma mensagem recebida (só metadados; o conteúdo é pedido ao descarregar). */
export interface AttachmentInfo {
  id: string;
  filename: string;
  contentType: string;
  size: number;
}

export interface AttachmentData {
  filename: string;
  contentType: string;
  data: Buffer;
}

export interface FetchedBody {
  html?: string;
  text?: string;
  inline: InlineImage[];
  attachments: AttachmentInfo[];
  messageIdHeader?: string;
  references?: string;
}

/** O que cada fornecedor (Gmail, Microsoft, IMAP) sabe fazer. */
export interface MailProvider {
  listFolder(folder: Folder, limit: number): Promise<SyncedMessage[]>;
  fetchBody(providerId: string): Promise<FetchedBody>;
  downloadAttachment(providerId: string, attachmentId: string): Promise<AttachmentData>;
  setRead(providerId: string, read: boolean): Promise<void>;
  setStarred(providerId: string, starred: boolean): Promise<void>;
  archive(providerId: string): Promise<void>;
  trash(providerId: string): Promise<void>;
  /** Devolve à caixa de entrada (a partir do lixo eletrónico ou dos eliminados). */
  restore(providerId: string, from: Folder): Promise<void>;
  /** Envia uma mensagem completa (texto, HTML, logótipos da assinatura e anexos). */
  send(mail: MailOptions, threadId: string | null): Promise<void>;
  /** Guarda a mensagem na pasta Rascunhos; devolve o identificador do rascunho (como em listFolder). */
  saveDraft(mail: MailOptions, threadId: string | null): Promise<string>;
  /** Apaga um rascunho guardado antes pelo e-Connecta (substituído por uma versão mais recente). */
  deleteDraft(providerId: string): Promise<void>;
  /** A mensagem completa, tal como está no servidor (ficheiro .eml). */
  raw(providerId: string): Promise<Buffer>;
  /** Limite de tamanho da mensagem completa para este fornecedor (bytes). */
  readonly maxSendBytes: number;
  close?(): Promise<void>;
}

export const MAX_INLINE_BYTES = 3 * 1024 * 1024;

/** Corre tarefas com no máximo `limit` em paralelo. */
export async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/** "Nome <email>" → { name, address } */
export function parseAddress(raw: string | undefined): Address | undefined {
  if (!raw) return undefined;
  const m = raw.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  if (m) return { name: m[1]!.trim() || undefined, address: m[2]!.trim().toLowerCase() };
  const a = raw.trim();
  return a ? { address: a.toLowerCase() } : undefined;
}

/** Divide "a@x, B <b@y>" respeitando vírgulas dentro de aspas. */
export function parseAddressList(raw: string | undefined): Address[] {
  if (!raw) return [];
  const parts: string[] = [];
  let cur = '';
  let quoted = false;
  for (const ch of raw) {
    if (ch === '"') quoted = !quoted;
    if (ch === ',' && !quoted) {
      parts.push(cur);
      cur = '';
    } else cur += ch;
  }
  parts.push(cur);
  return parts.map(parseAddress).filter((a): a is Address => Boolean(a));
}
