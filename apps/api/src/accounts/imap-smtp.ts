import { ImapFlow } from 'imapflow';
import nodemailer from 'nodemailer';

export interface ImapSmtpInput {
  address: string;
  username: string;
  password: string;
  imapHost: string;
  imapPort: number;
  smtpHost: string;
  smtpPort: number;
  smtpSecurity: 'ssl-tls' | 'starttls';
}

/** Valores conhecidos das contas do documento geral (secção 4). */
export const IMAP_PRESETS: Record<
  string,
  Omit<ImapSmtpInput, 'address' | 'username' | 'password'>
> = {
  'biosphere.pt': {
    imapHost: 'mail.biosphere.pt',
    imapPort: 993,
    smtpHost: 'mail.biosphere.pt',
    smtpPort: 465,
    smtpSecurity: 'ssl-tls',
  },
  // O certificado de "grupolampreia.com" é do alojamento (*.webserver.pt) e não serve para
  // esse nome. Usar o nome real do servidor de alojamento dá um certificado válido.
  'grupolampreia.com': {
    imapHost: 'cp128.webserver.pt',
    imapPort: 993,
    smtpHost: 'cp128.webserver.pt',
    smtpPort: 465,
    smtpSecurity: 'ssl-tls',
  },
};

const CERT_CODES = new Set([
  'CERT_HAS_EXPIRED',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
  'ERR_TLS_CERT_ALTNAME_INVALID',
  'CERT_NOT_YET_VALID',
]);

/** Traduz erros técnicos para português simples. */
export function explainMailError(err: unknown, server: string): string {
  const e = err as {
    code?: string;
    authenticationFailed?: boolean;
    responseCode?: number;
    message?: string;
  };
  const code = e?.code ?? '';
  if (CERT_CODES.has(code)) {
    return (
      `O certificado de segurança de ${server} não é válido (${code}). ` +
      'Por segurança o e-Connecta não aceita certificados inválidos. ' +
      'É preciso pedir a quem gere o servidor que corrija o certificado SSL.'
    );
  }
  if (e?.authenticationFailed || code === 'EAUTH' || e?.responseCode === 535) {
    return `${server} recusou o utilizador ou a palavra-passe. Confirme que estão certos.`;
  }
  if (code === 'ENOTFOUND')
    return `Não foi possível encontrar o servidor ${server}. Confirme o nome.`;
  if (code === 'ECONNREFUSED') return `${server} recusou a ligação nessa porta. Confirme a porta.`;
  if (code === 'ETIMEDOUT' || code === 'ETIMEOUT' || code === 'ESOCKET') {
    return `${server} não respondeu a tempo. Confirme o servidor e a porta, ou tente mais tarde.`;
  }
  return `Erro ao falar com ${server}: ${e?.message ?? 'erro desconhecido'}.`;
}

export async function testImap(input: ImapSmtpInput): Promise<void> {
  const client = new ImapFlow({
    host: input.imapHost,
    port: input.imapPort,
    secure: true,
    auth: { user: input.username, pass: input.password },
    logger: false,
    tls: { rejectUnauthorized: true },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
  });
  // Evita que um erro de socket depois do teste derrube a API.
  client.on('error', () => undefined);
  try {
    await client.connect();
    await client.status('INBOX', { messages: true });
  } catch (err) {
    throw new Error(`IMAP: ${explainMailError(err, input.imapHost)}`, { cause: err });
  } finally {
    await client.logout().catch(() => undefined);
  }
}

export async function testSmtp(input: ImapSmtpInput): Promise<void> {
  const transport = nodemailer.createTransport({
    host: input.smtpHost,
    port: input.smtpPort,
    secure: input.smtpSecurity === 'ssl-tls',
    requireTLS: input.smtpSecurity === 'starttls',
    auth: { user: input.username, pass: input.password },
    tls: { rejectUnauthorized: true },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
  });
  try {
    await transport.verify();
  } catch (err) {
    throw new Error(`SMTP: ${explainMailError(err, input.smtpHost)}`, { cause: err });
  } finally {
    transport.close();
  }
}
