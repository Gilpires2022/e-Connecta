import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/**
 * Cofre de credenciais (documento geral, secção 12).
 * Cifra senhas IMAP/SMTP e tokens OAuth com AES-256-GCM antes de irem para a base de dados.
 * A chave vive só no .env local (CREDENTIALS_ENCRYPTION_KEY, 32 bytes em base64).
 */
function key(): Buffer {
  const raw = process.env.CREDENTIALS_ENCRYPTION_KEY ?? '';
  const k = Buffer.from(raw, 'base64');
  if (k.length !== 32) {
    throw new Error(
      'CREDENTIALS_ENCRYPTION_KEY em falta ou inválida no .env (precisa de 32 bytes em base64).',
    );
  }
  return k;
}

export function seal(value: unknown): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ['v1', iv.toString('base64'), tag.toString('base64'), data.toString('base64')].join('.');
}

export function open<T>(sealed: string): T {
  const [version, iv, tag, data] = sealed.split('.');
  if (version !== 'v1' || !iv || !tag || !data)
    throw new Error('Credenciais com formato desconhecido.');
  const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  const plain = Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]);
  return JSON.parse(plain.toString('utf8')) as T;
}
