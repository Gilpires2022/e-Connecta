/**
 * Integrações externas. Cada uma será implementada no seu próprio módulo:
 * - microsoft: Microsoft Graph + OAuth 2.0 (Hotmail, IPBeja, OneDrive)
 * - google: Gmail API + OAuth 2.0
 * - imap: ImapFlow (IMAP) + Nodemailer (SMTP), sempre com TLS e certificados validados
 * - onedrive: arquivo .eml e anexos em Correio/<conta>/...
 */
export type IntegrationId = 'microsoft' | 'google' | 'imap' | 'onedrive';

export const INTEGRATIONS: readonly IntegrationId[] = ['microsoft', 'google', 'imap', 'onedrive'];
