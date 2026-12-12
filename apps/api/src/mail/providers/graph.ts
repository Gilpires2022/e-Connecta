import {
  Address,
  AttachmentData,
  MailOptions,
  AttachmentInfo,
  FetchedBody,
  Folder,
  InlineImage,
  MailProvider,
  MAX_INLINE_BYTES,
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

  async listFolder(folder: Folder, limit: number): Promise<SyncedMessage[]> {
    const box = {
      inbox: 'inbox',
      drafts: 'drafts',
      sent: 'sentitems',
      archive: 'archive',
      junk: 'junkemail',
      trash: 'deleteditems',
    }[folder];
    const select =
      'id,conversationId,subject,bodyPreview,from,toRecipients,ccRecipients,receivedDateTime,isRead,flag,hasAttachments,internetMessageId';
    const data = await this.call<{ value: GraphMessage[] }>(
      `/mailFolders/${box}/messages?$top=${limit}&$orderby=receivedDateTime desc&$select=${select}`,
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
    const m = await this.call<GraphMessage>(
      `/messages/${id}?$select=body,hasAttachments,internetMessageId`,
      {
        prefer: 'outlook.body-content-type="html"',
      },
    );
    const inline: InlineImage[] = [];
    const attachments: AttachmentInfo[] = [];
    const usesCid = /cid:/i.test(m.body?.content ?? '');
    if (m.hasAttachments || usesCid) {
      // Primeiro só os metadados (rápido). contentId só existe em fileAttachment, por isso vem no pedido individual.
      const atts = await this.call<{
        value: {
          id: string;
          name?: string;
          contentType?: string;
          isInline?: boolean;
          size?: number;
        }[];
      }>(`/messages/${id}/attachments?$select=id,name,contentType,isInline,size`).catch(() => ({
        value: [],
      }));
      for (const a of atts.value) {
        const isImage = (a.contentType ?? '').startsWith('image/');
        if (
          usesCid &&
          isImage &&
          (a.isInline || !m.hasAttachments) &&
          (a.size ?? 0) <= MAX_INLINE_BYTES
        ) {
          const full = await this.call<{ contentBytes?: string; contentId?: string }>(
            `/messages/${id}/attachments/${a.id}`,
          ).catch(() => undefined);
          if (full?.contentBytes && full.contentId) {
            inline.push({
              cid: full.contentId.replace(/[<>]/g, ''),
              dataUri: `data:${a.contentType};base64,${full.contentBytes}`,
            });
          }
        }
        if (!a.isInline) {
          attachments.push({
            id: a.id,
            filename: a.name || 'anexo',
            contentType: a.contentType ?? 'application/octet-stream',
            size: a.size ?? 0,
          });
        }
      }
    }
    const isHtml = m.body?.contentType === 'html';
    return {
      html: isHtml ? m.body?.content : undefined,
      text: isHtml ? undefined : m.body?.content,
      inline,
      attachments,
      messageIdHeader: m.internetMessageId,
    };
  }

  async downloadAttachment(id: string, attId: string): Promise<AttachmentData> {
    const a = await this.call<{ name?: string; contentType?: string; contentBytes?: string }>(
      `/messages/${id}/attachments/${attId}`,
    );
    if (!a.contentBytes)
      throw new Error('Este tipo de anexo (ex.: item do Outlook) ainda não pode ser descarregado.');
    return {
      filename: a.name || 'anexo',
      contentType: a.contentType ?? 'application/octet-stream',
      data: Buffer.from(a.contentBytes, 'base64'),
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
    await this.call(`/messages/${id}/move`, {
      method: 'POST',
      body: JSON.stringify({ destinationId: 'archive' }),
    });
  }

  async restore(id: string) {
    await this.call(`/messages/${id}/move`, {
      method: 'POST',
      body: JSON.stringify({ destinationId: 'inbox' }),
    });
  }

  async trash(id: string) {
    await this.call(`/messages/${id}/move`, {
      method: 'POST',
      body: JSON.stringify({ destinationId: 'deleteditems' }),
    });
  }

  /** O pedido de envio do Graph aceita até 4 MB (anexos em base64), ou seja ~3 MB de mensagem. */
  readonly maxSendBytes = 2.9 * 1024 * 1024;

  /**
   * Envia em JSON, com os destinatários explícitos.
   * (O envio em MIME do Graph ignorava o "Para" nas contas Outlook.com e mandava a mensagem
   * para a própria conta — por isso não é usado.)
   */
  async send(mail: MailOptions) {
    const message = this.toMessage(mail);
    if (
      !message.toRecipients.length &&
      !message.ccRecipients.length &&
      !message.bccRecipients.length
    ) {
      throw new Error('Microsoft: a mensagem não tem destinatários.');
    }
    await this.call('/sendMail', {
      method: 'POST',
      body: JSON.stringify({ message, saveToSentItems: true }),
    });
  }

  /** Criar uma mensagem sem a enviar deixa-a na pasta Rascunhos. */
  async saveDraft(mail: MailOptions): Promise<string> {
    const created = await this.call<{ id: string }>('/messages', {
      method: 'POST',
      body: JSON.stringify(this.toMessage(mail)),
    });
    return created.id;
  }

  async raw(id: string): Promise<Buffer> {
    const res = await fetch(`${API}/messages/${id}/$value`, {
      headers: { authorization: `Bearer ${await this.token()}` },
    });
    if (!res.ok) throw new Error(`Microsoft: erro ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  }

  async deleteDraft(id: string) {
    // Só apaga rascunhos (nunca uma mensagem recebida ou enviada).
    const m = await this.call<{ isDraft?: boolean }>(`/messages/${id}?$select=isDraft`);
    if (!m.isDraft) return;
    await this.call(`/messages/${id}`, { method: 'DELETE' });
  }

  private toMessage(mail: MailOptions) {
    // O e-Connecta passa sempre listas de { address, name } (ver MailService.deliver).
    const list = (v: MailOptions['to']): Address[] =>
      (
        (Array.isArray(v) ? v.flat() : v ? [v] : []) as (
          string | { address: string; name?: string }
        )[]
      ).map((a) =>
        typeof a === 'string' ? { address: a } : { address: a.address, name: a.name || undefined },
      );
    const rcpt = (v: MailOptions['to']) =>
      list(v).map((a) => ({
        emailAddress: { address: a.address, ...(a.name ? { name: a.name } : {}) },
      }));

    const attachments = (mail.attachments ?? []).map((a) => {
      const content = Buffer.isBuffer(a.content) ? a.content : Buffer.from(String(a.content ?? ''));
      return {
        '@odata.type': '#microsoft.graph.fileAttachment',
        name: a.filename || 'anexo',
        contentType: a.contentType || 'application/octet-stream',
        contentBytes: content.toString('base64'),
        ...(a.cid ? { contentId: a.cid, isInline: true } : {}),
      };
    });
    const total = attachments.reduce((n, a) => n + a.contentBytes.length, 0);
    if (total > 3.8 * 1024 * 1024) {
      throw new Error(
        'Microsoft: a mensagem com anexos passa de 3 MB, o limite atual para o Hotmail. Retire ou reduza anexos.',
      );
    }

    const message = {
      subject: mail.subject ?? '',
      body: { contentType: 'HTML', content: String(mail.html ?? mail.text ?? '') },
      toRecipients: rcpt(mail.to),
      ccRecipients: rcpt(mail.cc),
      bccRecipients: rcpt(mail.bcc),
      ...(attachments.length ? { attachments } : {}),
    };
    return message;
  }
}
