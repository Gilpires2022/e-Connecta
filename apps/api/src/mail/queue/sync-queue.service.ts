import { Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import { redisConnection } from './redis';

export const SYNC_QUEUE = 'mail-sync';
const ATTEMPTS = 5;

export interface SyncJob {
  accountId: string;
  reason: 'agendado' | 'manual';
}

export type SyncHandler = (job: SyncJob) => Promise<void>;

/**
 * Fila de sincronização por conta (BullMQ + Redis).
 * - enqueue: pedido imediato; o jobId por conta evita pedidos duplicados em espera.
 * - schedule: repetição periódica por conta.
 * - falhas: 5 tentativas com backoff exponencial (5 s, 10 s, 20 s...).
 */
@Injectable()
export class SyncQueueService implements OnApplicationShutdown {
  private readonly log = new Logger(SyncQueueService.name);
  private queue?: Queue<SyncJob>;
  private worker?: Worker<SyncJob>;

  private get q(): Queue<SyncJob> {
    if (!this.queue) {
      this.queue = new Queue<SyncJob>(SYNC_QUEUE, {
        connection: redisConnection(),
        defaultJobOptions: {
          attempts: ATTEMPTS,
          backoff: { type: 'exponential', delay: 5_000 },
          // true: permite voltar a pedir a mesma conta com o mesmo jobId
          removeOnComplete: true,
          removeOnFail: true,
        },
      });
      this.queue.on('error', (e) => this.log.warn(`Redis (fila): ${e.message}`));
    }
    return this.queue;
  }

  /** Liga o worker. O handler sabe sincronizar uma conta. */
  start(handler: SyncHandler): void {
    if (this.worker) return;
    this.worker = new Worker<SyncJob>(SYNC_QUEUE, (job) => handler(job.data), {
      connection: redisConnection(),
      concurrency: Number(process.env.SYNC_CONCURRENCY ?? 3),
    });
    this.worker.on('error', (e) => this.log.warn(`Redis (worker): ${e.message}`));
    this.worker.on('failed', (job, e) =>
      this.log.warn(
        `Sincronização ${job?.data.accountId} falhou (tentativa ${job?.attemptsMade}/${ATTEMPTS}): ${e.message}`,
      ),
    );
  }

  async enqueue(accountId: string, reason: SyncJob['reason'] = 'manual'): Promise<void> {
    await this.q.add('sync', { accountId, reason }, { jobId: `sync-${accountId}` });
  }

  async schedule(accountId: string, everyMs = 120_000): Promise<void> {
    await this.q.upsertJobScheduler(
      `sync-${accountId}`,
      { every: everyMs },
      { name: 'sync', data: { accountId, reason: 'agendado' } },
    );
  }

  async unschedule(accountId: string): Promise<void> {
    await this.q.removeJobScheduler(`sync-${accountId}`);
  }

  async onApplicationShutdown(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
  }
}
