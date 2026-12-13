import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Controller()
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  /** Liveness: o processo da API está a responder. Não toca na base de dados. */
  @Get('health')
  check() {
    return { status: 'ok', service: 'connecta-api' };
  }

  /** Readiness: a API consegue falar com a base de dados (PostgreSQL). */
  @Get('ready')
  async ready() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException({
        status: 'erro',
        service: 'connecta-api',
        checks: { database: 'falhou' },
      });
    }
    return { status: 'ok', service: 'connecta-api', checks: { database: 'ok' } };
  }
}
