import MailComposer from 'nodemailer/lib/mail-composer';
import {
  FetchedBody,
  InlineImage,
  MailProvider,
  mapLimit,
  MAX_INLINE_BYTES,
  OutgoingReply,
  parseAddress,
  parseAddressList,
  SyncedMessage,
} from '../types';

const API = 'https://gmail.googleapis.com/gmail/v1/users/me';

interface GmailPart {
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

  async listInbox(limit: number): Promise<SyncedMessage[]> {
    const list = await this.call<{ messages?: { id: string }[] }>(
      `/messages?labelIds=INBOX&maxResults=${limit}`,
    );
    const headers = ['From', 'To', 'Cc', 'Subject', 'Date', 'Message-ID', 'References']
      .map((h) => `metadataHeaders=${h}`)
      .join('&');
    return mapLimit(list.messages ?? [], 8, async ({ id }) => {
      const m = await this.call<GmailMessage>(`/messages/${id}?format=metadata&${headers}`);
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
    });
  }

  async fetchBody(providerId: string): Promise<FetchedBody> {
    const m = await this.call<GmailMessage>(`/messages/${providerId}?format=full`);
    let html: string | undefined;
    let text: string | undefined;
    let hasAttachments = false;
    const inlineParts: { cid: string; mime: string; part: GmailPart }[] = [];

    const walk = (p: GmailPart | undefined) => {
      if (!p) return;
      const cid = header(p, 'Content-ID')?.replace(/[<>]/g, '');
      if (p.mimeType === 'text/html' && p.body?.data && !p.filename) html ??= decode(p.body.data).toString('utf8');
      else if (p.mimeType === 'text/plain' && p.body?.data && !p.filename) text ??= decode(p.body.data).toString('utf8');
      else if (cid && p.mimeType?.startsWith('image/')) inlineParts.push({ cid, mime: p.mimeType, part: p });
      else if (p.filename) hasAttachments = true;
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
      if (data) inline.push({ cid, dataUri: `data:${mime};base64,${decode(data).toString('base64')}` });
    }
    return {
      html,
      text,
      inline,
      hasAttachments,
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

  async sendReply(_id: string, threadId: string | null, r: OutgoingReply) {
    const raw = await new MailComposer({
      from: r.from,
      to: r.to,
      cc: r.cc.length ? r.cc : undefined,
      subject: r.subject,
      text: r.text,
      html: r.html,
      inReplyTo: r.inReplyTo,
      references: r.references,
    })
      .compile()
      .build();
    await this.call('/messages/send', {
      method: 'POST',
      body: JSON.stringify({ raw: raw.toString('base64url'), ...(threadId ? { threadId } : {}) }),
    });
  }
}
