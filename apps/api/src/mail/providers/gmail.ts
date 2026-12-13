import { randomBytes } from 'node:crypto';
import {
  AttachmentData,
  buildMime,
  MailOptions,
  AttachmentInfo,
  FetchedBody,
  Folder,
  InlineImage,
  MailProvider,
  mapLimit,
  MAX_INLINE_BYTES,
  parseAddress,
  parseAddressList,
  SyncedMessage,
} from '../types';
import { folderOfLabels, type DeltaResult } from './delta';
import { currentHistoryId, readHistory } from './gmail-history';

const API = 'https://gmail.googleapis.com/gmail/v1/users/me';

interface GmailPart {
  partId?: string;
  mimeType?: string;
  filename?: string;
  headers?: { name: string; value: string }[];
  body?: { data?: string; attachmentId?: string; size?: number };
  parts?: GmailPart[];
}

interface GmailMessage {
  id: string;
  threadId: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  payload?: GmailPart;
}

function header(part: GmailPart | undefined, name: string): string | undefined {
  return part?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value;
}

function decode(data: string): Buffer {
  return Buffer.from(data, 'base64url');
}

function decodeEntities(s: string): string {
  return s
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function toSynced(m: GmailMessage): SyncedMessage {
  const from = parseAddress(header(m.payload, 'From'));
  return {
    providerId: m.id,
    threadId: m.threadId,
    fromName: from?.name,
    fromAddress: from?.address,
    to: parseAddressList(header(m.payload, 'To')),
    cc: parseAddressList(header(m.payload, 'Cc')),
    subject: header(m.payload, 'Subject') ?? '',
    snippet: decodeEntities(m.snippet ?? ''),
    receivedAt: new Date(Number(m.internalDate ?? Date.now())),
    isRead: !(m.labelIds ?? []).includes('UNREAD'),
    isStarred: (m.labelIds ?? []).includes('STARRED'),
    hasAttachments: false,
    messageIdHeader: header(m.payload, 'Message-ID'),
    references: header(m.payload, 'References'),
  };
}

export class GmailProvider implements MailProvider {
  constructor(private readonly token: () => Promise<string>) {}

  private async call<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${API}${path}`, {
      ...init,
      headers: {
        authorization: `Bearer ${await this.token()}`,
        ...(init?.body ? { 'content-type': 'application/json' } : {}),
      },
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      throw new Error(`Gmail: ${data.error?.message ?? `erro ${res.status}`}`);
    }
    return (await res.json()) as T;
  }

  async listFolder(folder: Folder, limit: number): Promise<SyncedMessage[]> {
    // O Gmail não tem pasta "Arquivo": são as mensagens que não estão em mais nenhuma pasta.
    const query =
      folder === 'archive'
        ? `q=${encodeURIComponent('-in:inbox -in:sent -in:drafts -in:spam -in:trash -in:chats')}`
        : `labelIds=${{ inbox: 'INBOX', drafts: 'DRAFT', sent: 'SENT', junk: 'SPAM', trash: 'TRASH' }[folder]}`;
    const extra = folder === 'junk' || folder === 'trash' ? '&includeSpamTrash=true' : '';
    const list = await this.call<{ messages?: { id: string }[] }>(
      `/messages?${query}&maxResults=${limit}${extra}`,
    );
    return mapLimit(list.messages ?? [], 8, async ({ id }) => toSynced(await this.metadata(id)));
  }

  private metadata(id: string) {
    const headers = ['From', 'To', 'Cc', 'Subject', 'Date', 'Message-ID', 'References']
      .map((h) => `metadataHeaders=${h}`)
      .join('&');
    return this.call<GmailMessage>(`/messages/${id}?format=metadata&${headers}`);
  }

  /** historyId atual da caixa. Ler ANTES de listar, para não perder alterações feitas durante a listagem. */
  currentHistoryId(): Promise<string> {
    return currentHistoryId(<T>(p: string) => this.call<T>(p));
  }

  /** Alterações desde `startHistoryId`. `ok: false` pede uma sincronização completa. */
  async readDelta(startHistoryId: string): Promise<DeltaResult> {
    const r = await readHistory(<T>(p: string) => this.call<T>(p), startHistoryId);
    if (!r.ok) return r;
    const removed = new Set(r.delta.removed);
    const fetched = await mapLimit(r.delta.changed, 8, async (id) => {
      try {
        const m = await this.metadata(id);
        const folder = folderOfLabels(m.labelIds ?? []);
        return folder ? { folder, message: toSynced(m) } : null;
      } catch (e) {
        // 404: a mensagem foi apagada entretanto.
        if (e instanceof Error && /404|not found/i.test(e.message)) {
          removed.add(id);
          return null;
        }
        throw e;
      }
    });
    return {
      ok: true,
      upserts: fetched.filter((x): x is NonNullable<typeof x> => x !== null),
      removed: [...removed],
      historyId: r.delta.historyId,
    };
  }

  async fetchBody(providerId: string): Promise<FetchedBody> {
    const m = await this.call<GmailMessage>(`/messages/${providerId}?format=full`);
    let html: string | undefined;
    let text: string | undefined;
    const attachments: AttachmentInfo[] = [];
    const inlineParts: { cid: string; mime: string; part: GmailPart }[] = [];

    const walk = (p: GmailPart | undefined) => {
      if (!p) return;
      const cid = header(p, 'Content-ID')?.replace(/[<>]/g, '');
      if (p.mimeType === 'text/html' && p.body?.data && !p.filename)
        html ??= decode(p.body.data).toString('utf8');
      else if (p.mimeType === 'text/plain' && p.body?.data && !p.filename)
        text ??= decode(p.body.data).toString('utf8');
      else if (cid && p.mimeType?.startsWith('image/'))
        inlineParts.push({ cid, mime: p.mimeType, part: p });
      else if (p.filename && p.partId) {
        // partId é estável; o attachmentId do Gmail muda a cada pedido.
        attachments.push({
          id: p.partId,
          filename: p.filename,
          contentType: p.mimeType ?? 'application/octet-stream',
          size: p.body?.size ?? 0,
        });
      }
      p.parts?.forEach(walk);
    };
    walk(m.payload);

    const inline: InlineImage[] = [];
    for (const { cid, mime, part } of inlineParts) {
      if ((part.body?.size ?? 0) > MAX_INLINE_BYTES) continue;
      let data = part.body?.data;
      if (!data && part.body?.attachmentId) {
        const att = await this.call<{ data: string }>(
          `/messages/${providerId}/attachments/${part.body.attachmentId}`,
        );
        data = att.data;
      }
      if (data)
        inline.push({ cid, dataUri: `data:${mime};base64,${decode(data).toString('base64')}` });
    }
    return {
      html,
      text,
      inline,
      attachments,
      messageIdHeader: header(m.payload, 'Message-ID'),
      references: header(m.payload, 'References'),
    };
  }

  private modify(id: string, add: string[], remove: string[]) {
    return this.call(`/messages/${id}/modify`, {
      method: 'POST',
      body: JSON.stringify({ addLabelIds: add, removeLabelIds: remove }),
    });
  }

  async setRead(id: string, read: boolean) {
    await (read ? this.modify(id, [], ['UNREAD']) : this.modify(id, ['UNREAD'], []));
  }

  async setStarred(id: string, starred: boolean) {
    await (starred ? this.modify(id, ['STARRED'], []) : this.modify(id, [], ['STARRED']));
  }

  async archive(id: string) {
    await this.modify(id, [], ['INBOX']);
  }

  async trash(id: string) {
    await this.call(`/messages/${id}/trash`, { method: 'POST' });
  }

  async restore(id: string, from: Folder) {
    if (from === 'trash') await this.call(`/messages/${id}/untrash`, { method: 'POST' });
    await this.modify(id, ['INBOX'], from === 'junk' ? ['SPAM'] : []);
  }

  async downloadAttachment(providerId: string, partId: string): Promise<AttachmentData> {
    const m = await this.call<GmailMessage>(`/messages/${providerId}?format=full`);
    let found: GmailPart | undefined;
    const walk = (p: GmailPart | undefined) => {
      if (!p || found) return;
      if (p.partId === partId) found = p;
      else p.parts?.forEach(walk);
    };
    walk(m.payload);
    if (!found) throw new Error('Anexo não encontrado.');
    let data = found.body?.data;
    if (!data && found.body?.attachmentId) {
      data = (
        await this.call<{ data: string }>(
          `/messages/${providerId}/attachments/${found.body.attachmentId}`,
        )
      ).data;
    }
    return {
      filename: found.filename || 'anexo',
      contentType: found.mimeType ?? 'application/octet-stream',
      data: decode(data ?? ''),
    };
  }

  /** O envio "multipart" do Gmail aceita mensagens até 35 MB. */
  readonly maxSendBytes = 30 * 1024 * 1024;

  /** Guarda em Rascunhos (rascunho do Gmail). Devolve o id da mensagem, como em listFolder. */
  async saveDraft(mail: MailOptions, threadId: string | null): Promise<string> {
    const raw = await buildMime(mail, true);
    const boundary = `connecta_${randomBytes(12).toString('hex')}`;
    const body = Buffer.concat([
      Buffer.from(
        `--${boundary}
Content-Type: application/json; charset=UTF-8

` +
          JSON.stringify(threadId ? { message: { threadId } } : {}) +
          `
--${boundary}
Content-Type: message/rfc822

`,
      ),
      raw,
      Buffer.from(`
--${boundary}--`),
    ]);
    const res = await fetch(
      'https://gmail.googleapis.com/upload/gmail/v1/users/me/drafts?uploadType=multipart',
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${await this.token()}`,
          'content-type': `multipart/related; boundary=${boundary}`,
        },
        body,
      },
    );
    const data = (await res.json().catch(() => ({}))) as {
      message?: { id?: string };
      error?: { message?: string };
    };
    if (!res.ok) throw new Error(`Gmail: ${data.error?.message ?? `erro ${res.status}`}`);
    return data.message?.id ?? '';
  }

  async raw(id: string): Promise<Buffer> {
    const m = await this.call<{ raw?: string }>(`/messages/${id}?format=raw`);
    if (!m.raw) throw new Error('Gmail: mensagem sem conteúdo.');
    return decode(m.raw);
  }

  /** Procura o rascunho pela mensagem e apaga-o. */
  async deleteDraft(messageId: string) {
    let pageToken = '';
    for (let page = 0; page < 5; page++) {
      const list = await this.call<{
        drafts?: { id: string; message: { id: string } }[];
        nextPageToken?: string;
      }>(`/drafts?maxResults=500${pageToken ? `&pageToken=${pageToken}` : ''}`);
      const found = list.drafts?.find((d) => d.message.id === messageId);
      if (found) {
        const res = await fetch(`${API}/drafts/${found.id}`, {
          method: 'DELETE',
          headers: { authorization: `Bearer ${await this.token()}` },
        });
        if (!res.ok && res.status !== 404) throw new Error(`Gmail: erro ${res.status}`);
        return;
      }
      if (!list.nextPageToken) return;
      pageToken = list.nextPageToken;
    }
  }

  async send(mail: MailOptions, threadId: string | null) {
    const raw = await buildMime(mail, true);
    const boundary = `connecta_${randomBytes(12).toString('hex')}`;
    const body = Buffer.concat([
      Buffer.from(
        `--${boundary}
Content-Type: application/json; charset=UTF-8

` +
          JSON.stringify(threadId ? { threadId } : {}) +
          `
--${boundary}
Content-Type: message/rfc822

`,
      ),
      raw,
      Buffer.from(`
--${boundary}--`),
    ]);
    const res = await fetch(
      'https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=multipart',
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${await this.token()}`,
          'content-type': `multipart/related; boundary=${boundary}`,
        },
        body,
      },
    );
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      throw new Error(`Gmail: ${data.error?.message ?? `erro ${res.status}`}`);
    }
  }
}
