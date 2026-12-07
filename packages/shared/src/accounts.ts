/**
 * Tipos de conta de e-mail (documento geral, secção 4).
 * Nunca incluir palavras-passe ou tokens nestes tipos: as credenciais
 * vivem apenas cifradas no servidor ou no cofre do sistema operativo.
 */
export type EmailProvider = 'microsoft' | 'google' | 'imap';

export type SignatureKind = 'pessoal' | 'grupo-lampreia' | 'mestrado' | 'biosphere';

export interface ImapSmtpSettings {
  imapHost: string;
  imapPort: 993;
  smtpHost: string;
  smtpPort: 465 | 587;
  smtpSecurity: 'ssl-tls' | 'starttls';
  /** O e-Connecta nunca ignora certificados inválidos. */
  rejectUnauthorized: true;
}

export interface EmailAccountConfig {
  address: string;
  provider: EmailProvider;
  signature: SignatureKind;
  imapSmtp?: ImapSmtpSettings;
}
