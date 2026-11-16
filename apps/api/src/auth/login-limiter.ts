/**
 * Travão simples contra tentativas repetidas de palavra-passe:
 * 5 falhas em 15 minutos bloqueiam esse IP durante 15 minutos.
 */
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;

const failures = new Map<string, number[]>();

function recent(key: string): number[] {
  const now = Date.now();
  const list = (failures.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  failures.set(key, list);
  return list;
}

export function isBlocked(key: string): boolean {
  return recent(key).length >= MAX_FAILURES;
}

export function recordFailure(key: string): void {
  recent(key).push(Date.now());
}

export function clearFailures(key: string): void {
  failures.delete(key);
}
