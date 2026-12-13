import type { ConnectionOptions } from 'bullmq';

/** Converte REDIS_URL nas opções de ligação do BullMQ. */
export function redisConnection(
  url: string = process.env.REDIS_URL ?? 'redis://localhost:6379',
): ConnectionOptions {
  const u = new URL(url);
  return {
    host: u.hostname,
    port: Number(u.port || 6379),
    username: u.username ? decodeURIComponent(u.username) : undefined,
    password: u.password ? decodeURIComponent(u.password) : undefined,
    db: u.pathname.length > 1 ? Number(u.pathname.slice(1)) : 0,
    tls: u.protocol === 'rediss:' ? {} : undefined,
    // obrigatório para o Worker do BullMQ
    maxRetriesPerRequest: null,
  };
}
