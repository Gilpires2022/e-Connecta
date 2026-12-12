import { Agent, setGlobalDispatcher } from 'undici';

/**
 * Recuperação da rede depois de o PC adormecer.
 * Ao acordar, as ligações abertas antes de dormir ficam "mortas" e o fetch do Node
 * continuava a falhar ("fetch failed") até o e-Connecta ser reiniciado.
 * Trocar o "dispatcher" global fecha essas ligações e obriga a abrir ligações novas.
 */
export function resetNetwork(): void {
  setGlobalDispatcher(
    new Agent({
      keepAliveTimeout: 10_000,
      keepAliveMaxTimeout: 60_000,
      connect: { timeout: 20_000 },
    }),
  );
}

const NETWORK_CODES = new Set([
  'ENOTFOUND',
  'EAI_AGAIN',
  'ECONNRESET',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'ENETUNREACH',
  'EHOSTUNREACH',
  'EPIPE',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_SOCKET',
  'UND_ERR_CLOSED',
]);

/** Erro de rede (sem internet, DNS, ligação caída) — vale a pena tentar de novo daqui a pouco. */
export function isNetworkError(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string }; message?: string };
  const code = e?.code ?? e?.cause?.code;
  if (code && NETWORK_CODES.has(code)) return true;
  const msg = e?.message ?? '';
  return /fetch failed|Não foi possível encontrar o servidor|não respondeu a tempo|getaddrinfo|Failed to establish connection|in required time|Connection not available|ETIMEDOUT|ECONNRESET/i.test(
    msg,
  );
}

/** Mensagem simples para o utilizador. */
export function networkMessage(): string {
  return 'Não foi possível ligar ao servidor desta conta (sem internet ou servidor lento). O e-Connecta continua a tentar sozinho a cada minuto.';
}
