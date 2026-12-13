import type { Folder, SyncedMessage } from '../types';

export interface DeltaMessage {
  folder: Folder;
  message: SyncedMessage;
}

export type DeltaResult =
  | {
      ok: true;
      /** Mensagens novas ou alteradas, já com a pasta atual. */
      upserts: DeltaMessage[];
      /** IDs apagados no servidor: o único caso em que se remove da base de dados. */
      removed: string[];
      /** Guardar no SyncState para a próxima vez. */
      historyId: string;
    }
  | { ok: false; reason: 'expired' | 'too-large' };

/** Fornecedor com sincronização incremental (por agora, só o Gmail). */
export interface DeltaProvider {
  currentHistoryId(): Promise<string>;
  readDelta(startHistoryId: string): Promise<DeltaResult>;
}

export function isDeltaProvider(p: unknown): p is DeltaProvider {
  const d = p as Partial<DeltaProvider> | null;
  return typeof d?.readDelta === 'function' && typeof d?.currentHistoryId === 'function';
}

/** Pasta do e-Connecta a partir das etiquetas do Gmail. `null`: ignorar (conversas do Chat). */
export function folderOfLabels(labels: string[]): Folder | null {
  if (labels.includes('CHAT')) return null;
  if (labels.includes('TRASH')) return 'trash';
  if (labels.includes('SPAM')) return 'junk';
  if (labels.includes('DRAFT')) return 'drafts';
  if (labels.includes('INBOX')) return 'inbox';
  if (labels.includes('SENT')) return 'sent';
  return 'archive';
}
