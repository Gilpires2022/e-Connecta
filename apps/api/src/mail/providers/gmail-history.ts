/** GET autenticado relativo a /users/me (o GmailProvider passa o seu `call`). */
export type Get = <T>(path: string) => Promise<T>;

export interface HistoryDelta {
  /** Mensagens novas ou com etiquetas alteradas: voltar a ler os cabeçalhos. */
  changed: string[];
  /** Mensagens apagadas: remover da base de dados. */
  removed: string[];
  /** Guardar no SyncState para a próxima vez. */
  historyId: string;
}

export type HistoryResult =
  { ok: true; delta: HistoryDelta } | { ok: false; reason: 'expired' | 'too-large' };

interface Ref {
  message: { id: string };
}
interface HistoryRecord {
  messagesAdded?: Ref[];
  messagesDeleted?: Ref[];
  labelsAdded?: Ref[];
  labelsRemoved?: Ref[];
}
interface HistoryPage {
  history?: HistoryRecord[];
  nextPageToken?: string;
  historyId?: string;
}

/** O historyId atual da caixa: ponto de partida depois de uma sincronização completa. */
export async function currentHistoryId(get: Get): Promise<string> {
  const p = await get<{ historyId: string }>('/profile');
  return p.historyId;
}

function isExpired(e: unknown): boolean {
  // O Gmail responde 404 quando o historyId é demasiado antigo (cerca de 1 semana).
  return e instanceof Error && /404|not found/i.test(e.message);
}

/**
 * Lê as alterações desde `startHistoryId`.
 * `ok: false` significa: fazer uma sincronização completa e guardar um historyId novo.
 */
export async function readHistory(
  get: Get,
  startHistoryId: string,
  maxPages = 20,
): Promise<HistoryResult> {
  const changed = new Set<string>();
  const removed = new Set<string>();
  let latest = startHistoryId;
  let pageToken: string | undefined;

  for (let page = 0; page < maxPages; page++) {
    const qs = new URLSearchParams({ startHistoryId, maxResults: '500' });
    for (const t of ['messageAdded', 'messageDeleted', 'labelAdded', 'labelRemoved']) {
      qs.append('historyTypes', t);
    }
    if (pageToken) qs.set('pageToken', pageToken);

    let res: HistoryPage;
    try {
      res = await get<HistoryPage>(`/history?${qs.toString()}`);
    } catch (e) {
      if (isExpired(e)) return { ok: false, reason: 'expired' };
      throw e;
    }

    for (const h of res.history ?? []) {
      for (const m of h.messagesAdded ?? []) changed.add(m.message.id);
      for (const m of h.labelsAdded ?? []) changed.add(m.message.id);
      for (const m of h.labelsRemoved ?? []) changed.add(m.message.id);
      for (const m of h.messagesDeleted ?? []) removed.add(m.message.id);
    }
    if (res.historyId) latest = res.historyId;

    if (!res.nextPageToken) {
      for (const id of removed) changed.delete(id);
      return {
        ok: true,
        delta: { changed: [...changed], removed: [...removed], historyId: latest },
      };
    }
    pageToken = res.nextPageToken;
  }
  return { ok: false, reason: 'too-large' };
}
