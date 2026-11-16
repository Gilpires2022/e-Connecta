import {
  Address,
  FetchedBody,
  InlineImage,
  MailProvider,
  MAX_INLINE_BYTES,
  OutgoingReply,
  SyncedMessage,
} from '../types';

const API = 'https://graph.microsoft.com/v1.0/me';

interface GraphRecipient {
  emailAddress?: { name?: string; address?: string };
}

interface GraphMessage {
  id: string;
  conversationId?: string;
  subject?: string;
  bodyPreview?: string;
  from?: GraphRecipient;
  toRecipients?: GraphRecipient[];
  ccRecipients?: GraphRecipient[];
  receivedDateTime?: string;
  isRead?: boolean;
  flag?: { flagStatus?: string };
  hasAttachments?: boolean;
  internetMessageId?: string;
  body?: { contentType?: string; content?: string };
}

function addr(r: GraphRecipient | undefined): Address | undefined {
  const a = r?.emailAddress?.address;
  return a ? { name: r?.emailAddress?.name || undefined, address: a.toLowerCase() } : undefined;
}

function addrs(list: GraphRecipient[] | undefined): Address[] {
  return (list ?? []).map(addr).filter((a): a is Address => Boolean(a));
}

function recipients(list: Address[]) {
  return list.map((a) => ({ emailAddress: { address: a.address, name: a.name } }));
}

export class GraphProvider implements MailProvider {
  constructor(private readonly token: () => Promise<string>) {}

  private async call<T>(path: string, init?: RequestInit & { prefer?: string }): Promise<T> {
    const res = await fetch(`${API}${path}`, {
      ...init,
      headers: {
        authorization: `Bearer ${await this.token()}`,
        ...(init?.body ? { 'content-type': 'application/json' } : {}),
        ...(init?.prefer ? { prefer: init.prefer } : {}),
      },
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      throw new Error(`Microsoft: ${data.error?.message ?? `erro ${res.status}`}`);
    }
    if (res.status === 202 || res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  async listInbox(limit: number): Promise<SyncedMessage[]> {
    const select =
      'id,conversationId,subject,bodyPreview,from,toRecipients,ccRecipients,receivedDateTime,isRead,flag,hasAttachments,internetMessageId';
    const data = await this.call<{ value: GraphMessage[] }>(
      `/mailFolders/inbox/messages?$top=${limit}&$orderby=receivedDateTime desc&$select=${select}`,
    );
    return data.value.map((m) => {
      const from = addr(m.from);
      return {
        providerId: m.id,
        threadId: m.conversationId,
        fromName: from?.name,
        fromAddress: from?.address,
        to: addrs(m.toRecipients),
        cc: addrs(m.ccRecipients),
        subject: m.subject ?? '',
        snippet: m.bodyPreview ?? '',
        receivedAt: new Date(m.receivedDateTime ?? Date.now()),
        isRead: Boolean(m.isRead),
        isStarred: m.flag?.flagStatus === 'flagged',
        hasAttachments: Boolean(m.hasAttachments),
        messageIdHeader: m.internetMessageId,
      };
    });
  }

  async fetchBody(id: string): Promise<FetchedBody> {
    const m = await this.call<GraphMessage>(`/messages/${id}?$select=body,hasAttachments,internetMessageId`, {
      prefer: 'outlook.body-content-type="html"',
    });
    const inline: InlineImage[] = [];
    // Só vale a pena pedir os anexos se o HTML usa imagens incorporadas (cid:).
    if (/cid:/i.test(m.body?.content ?? '')) {
      const atts = await this.call<{
        value: { contentId?: string; contentType?: string; contentBytes?: string; isInline?: boolean; size?: number }[];
      }>(`/messages/${id}/attachments`).catch(() => ({ value: [] }));
      for (const a of atts.value) {
        if (!a.contentId || !a.contentBytes || (a.size ?? 0) > MAX_INLINE_BYTES) continue;
        inline.push({
          cid: a.contentId.replace(/[<>]/g, ''),
          dataUri: `data:${a.contentType ?? 'image/png'};base64,${a.contentBytes}`,
        });
      }
    }
    const isHtml = m.body?.contentType === 'html';
    return {
      html: isHtml ? m.body?.content : undefined,
      text: isHtml ? undefined : m.body?.content,
      inline,
      messageIdHeader: m.internetMessageId,
    };
  }

  async setRead(id: string, read: boolean) {
    await this.call(`/messages/${id}`, { method: 'PATCH', body: JSON.stringify({ isRead: read }) });
  }

  async setStarred(id: string, starred: boolean) {
    await this.call(`/messages/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ flag: { flagStatus: starred ? 'flagged' : 'notFlagged' } }),
    });
  }

  async archive(id: string) {
    await this.call(`/messages/${id}/move`, { method: 'POST', body: JSON.stringify({ destinationId: 'archive' }) });
  }

  async trash(id: string) {
    await this.call(`/messages/${id}/move`, {
      method: 'POST',
      body: JSON.stringify({ destinationId: 'deleteditems' }),
    });
  }

  async sendReply(id: string, _threadId: string | null, r: OutgoingReply) {
    // O Graph acrescenta sozinho a citação da mensagem original; "comment" é só o texto novo.
    const comment = r.text
      .split('\n')
      .map((l) => l.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'))
      .join('<br>');
    await this.call(`/messages/${id}/reply`, {
      method: 'POST',
      body: JSON.stringify({
        message: { toRecipients: recipients(r.to), ccRecipients: recipients(r.cc) },
        comment,
      }),
    });
  }
}
