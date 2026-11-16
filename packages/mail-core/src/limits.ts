/** Limites iniciais (secção 12). */
export const MAIL_LIMITS = {
  attachmentBytes: 50 * 1024 * 1024,
  messageBytes: 75 * 1024 * 1024,
  autoPreviewBytes: 25 * 1024 * 1024,
} as const;
