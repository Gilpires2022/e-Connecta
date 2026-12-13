const EMAIL = /([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)/g;
const BEARER = /(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi;
const SECRET =
  /(\w*(?:token|password|secret)|authorization|cookie)(["']?\s*[:=]\s*["']?)([^\s"',;&]+)/gi;

/** gilberto@exemplo.pt -> g***@exemplo.pt */
export function maskEmail(text: string): string {
  return text.replace(EMAIL, '$1***@$2');
}

/** Esconde segredos (tokens, palavras-passe, cookies) e mascara e-mails. */
export function redact(text: string): string {
  return maskEmail(text.replace(BEARER, '$1[oculto]').replace(SECRET, '$1$2[oculto]'));
}
