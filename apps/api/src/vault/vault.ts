import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/**
 * Cofre de credenciais (documento geral, secção 12).
 * AES-256-GCM. Chaves por versão no .env (32 bytes em base64):
 *   v1 -> CREDENTIALS_ENCRYPTION_KEY
 *   v2 -> CREDENTIALS_ENCRYPTION_KEY_V2, e assim por diante.
 * A versão usada para cifrar é CREDENTIALS_ACTIVE_KEY_VERSION (por omissão, 1).
 * A versão vai no prefixo do valor cifrado ("v2.<iv>.<tag>.<dados>").
 */
function envName(version: number): string {
  return version === 1 ? 'CREDENTIALS_ENCRYPTION_KEY' : `CREDENTIALS_ENCRYPTION_KEY_V${version}`;
}

function keyFor(version: number): Buffer {
  const name = envName(version);
  const k = Buffer.from(process.env[name] ?? '', 'base64');
  if (k.length !== 32) {
    throw new Error(`${name} em falta ou inválida no .env (precisa de 32 bytes em base64).`);
  }
  return k;
}

export function activeVersion(): number {
  const v = Number(process.env.CREDENTIALS_ACTIVE_KEY_VERSION || 1);
  if (!Number.isInteger(v) || v < 1) {
    throw new Error('CREDENTIALS_ACTIVE_KEY_VERSION inválida (use um inteiro >= 1).');
  }
  return v;
}

export function versionOf(sealed: string): number {
  const m = /^v(\d+)\./.exec(sealed);
  if (!m) throw new Error('Credenciais com formato desconhecido.');
  return Number(m[1]);
}

export function seal(value: unknown): string {
  const version = activeVersion();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyFor(version), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    `v${version}`,
    iv.toString('base64'),
    tag.toString('base64'),
    data.toString('base64'),
  ].join('.');
}

export function open<T>(sealed: string): T {
  const [, iv, tag, data] = sealed.split('.');
  if (!iv || !tag || !data) throw new Error('Credenciais com formato desconhecido.');
  const decipher = createDecipheriv(
    'aes-256-gcm',
    keyFor(versionOf(sealed)),
    Buffer.from(iv, 'base64'),
  );
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  const plain = Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]);
  return JSON.parse(plain.toString('utf8')) as T;
}
