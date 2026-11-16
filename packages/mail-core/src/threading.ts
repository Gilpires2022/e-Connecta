/**
 * Ligação a conversas por cabeçalhos, não pelo assunto (secção 7, "Tarefas e e-mail").
 */
export interface ThreadingHeaders {
  messageId: string;
  inReplyTo?: string;
  references?: string[];
}

/** Devolve os Message-IDs que identificam a conversa a que a mensagem pertence. */
export function threadKeys(headers: ThreadingHeaders): string[] {
  const keys = new Set<string>([headers.messageId]);
  if (headers.inReplyTo) keys.add(headers.inReplyTo);
  for (const ref of headers.references ?? []) keys.add(ref);
  return [...keys];
}
