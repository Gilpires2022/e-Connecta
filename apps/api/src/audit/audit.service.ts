import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { maskEmail } from './redact';

/** Quantos dias se guardam os registos de auditoria. */
const RETENTION_DAYS = 180;
const PURGE_EVERY_MS = 24 * 60 * 60 * 1000;

export interface AuditInput {
  action: string;
  ok?: boolean;
  userId?: string | null;
  req?: Request;
  /** Texto curto, sem segredos. Os e-mails são mascarados antes de guardar. */
  detail?: string;
}

@Injectable()
export class AuditService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Auditoria');
  private timer?: NodeJS.Timeout;
  private first?: NodeJS.Timeout;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    this.first = setTimeout(() => void this.purge(), 30_000);
    this.timer = setInterval(() => void this.purge(), PURGE_EVERY_MS);
  }

  onModuleDestroy() {
    if (this.first) clearTimeout(this.first);
    if (this.timer) clearInterval(this.timer);
  }

  /** Nunca lança erro: uma falha no registo não pode derrubar o pedido. */
  async record(input: AuditInput): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          action: input.action,
          ok: input.ok ?? true,
          userId: input.userId ?? null,
          ip: input.req?.ip ?? null,
          userAgent: input.req?.get('user-agent')?.slice(0, 300) ?? null,
          detail: input.detail ? maskEmail(input.detail).slice(0, 500) : null,
        },
      });
    } catch (e) {
      this.log.warn(`Não consegui registar "${input.action}": ${(e as Error).message}`);
    }
  }

  private async purge() {
    try {
      const cutoff = new Date(Date.now() - RETENTION_DAYS * 86_400_000);
      const { count } = await this.prisma.auditLog.deleteMany({
        where: { createdAt: { lt: cutoff } },
      });
      if (count)
        this.log.log(
          `${count} registo(s) de auditoria com mais de ${RETENTION_DAYS} dias apagado(s).`,
        );
    } catch (e) {
      this.log.warn(`Limpeza da auditoria falhou: ${(e as Error).message}`);
    }
  }
}
