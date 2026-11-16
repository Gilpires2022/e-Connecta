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

export interface FetchedBody {
  html?: string;
  text?: string;
  inline: InlineImage[];
  hasAttachments?: boolean;
  messageIdHeader?: string;
  references?: string;
}

export interface OutgoingReply {
  from: Address;
  to: Address[];
  cc: Address[];
  subject: string;
  /** Texto escrito pelo utilizador. */
  text: string;
  /** Mesmo texto em HTML, já com a citação da mensagem original. */
  html: string;
  inReplyTo?: string;
  references?: string;
}

/** O que cada fornecedor (Gmail, Microsoft, IMAP) sabe fazer. */
export interface MailProvider {
  listInbox(limit: number): Promise<SyncedMessage[]>;
  fetchBody(providerId: string): Promise<FetchedBody>;
  setRead(providerId: string, read: boolean): Promise<void>;
  setStarred(providerId: string, starred: boolean): Promise<void>;
  archive(providerId: string): Promise<void>;
  trash(providerId: string): Promise<void>;
  sendReply(providerId: string, threadId: string | null, reply: OutgoingReply): Promise<void>;
  close?(): Promise<void>;
}

export const MAX_INLINE_BYTES = 3 * 1024 * 1024;

/** Corre tarefas com no máximo `limit` em paralelo. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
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
