import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

export interface SyncMarks {
  historyId?: string | null;
  deltaLink?: string | null;
  uidValidity?: string | null;
  uidNext?: number | null;
}

/** Marca de progresso da sincronização, por conta e pasta. */
@Injectable()
export class SyncStateService {
  constructor(private readonly prisma: PrismaService) {}

  get(accountId: string, folder: string) {
    return this.prisma.syncState.findUnique({
      where: { accountId_folder: { accountId, folder } },
    });
  }

  save(accountId: string, folder: string, marks: SyncMarks) {
    return this.prisma.syncState.upsert({
      where: { accountId_folder: { accountId, folder } },
      create: { accountId, folder, ...marks },
      update: marks,
    });
  }

  /** Sem `folder`, apaga todas as marcas da conta (ao desligar a conta ou forçar nova sincronização completa). */
  clear(accountId: string, folder?: string) {
    return this.prisma.syncState.deleteMany({
      where: { accountId, ...(folder ? { folder } : {}) },
    });
  }
}
