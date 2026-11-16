import { createHash, randomBytes } from 'node:crypto';

export const SESSION_COOKIE = 'connecta_session';
/** Duração de uma sessão: 30 dias. */
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export function newSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

/** Só o hash do token é guardado na base de dados. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
