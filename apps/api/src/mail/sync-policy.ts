/** Chaves (coluna "folder" do SyncState) das marcas do Gmail: são da caixa inteira, não de uma pasta. */
export const HISTORY_KEY = 'gmail:history';
/** O updatedAt desta linha só muda numa sincronização completa: é a "última completa". */
export const FULL_KEY = 'gmail:full';

/** De quanto em quanto tempo se reconcilia tudo, mesmo com o delta a funcionar. */
export const FULL_SYNC_EVERY_MS = 24 * 60 * 60 * 1000;

export interface SyncSnapshot {
  historyId?: string | null;
  lastFullAt?: Date | null;
}

/** true: ler a caixa toda (sem marca, marca antiga demais ou relógio inconsistente). */
export function needsFullSync(s: SyncSnapshot, now: Date, everyMs = FULL_SYNC_EVERY_MS): boolean {
  if (!s.historyId || !s.lastFullAt) return true;
  const age = now.getTime() - s.lastFullAt.getTime();
  return age < 0 || age >= everyMs;
}
