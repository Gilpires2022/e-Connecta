import type { Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import type { DeltaMessage } from './providers/delta';
import { searchHead } from './search';
import type { Folder, SyncedMessage } from './types';

/** Só o que este módulo usa do Prisma (permite testar com uma base simulada). */
export type StoreDb = Pick<PrismaService, 'emailMessage'>;

async function upsertOne(db: StoreDb, accountId: string, folder: Folder, m: SyncedMessage) {
  const data = {
    threadId: m.threadId ?? null,
    fromName: m.fromName ?? null,
    fromAddress: m.fromAddress ?? null,
    toList: m.to as unknown as Prisma.InputJsonValue,
    ccList: m.cc as unknown as Prisma.InputJsonValue,
    subject: m.subject,
    receivedAt: m.receivedAt,
    isRead: m.isRead,
    isStarred: m.isStarred,
    messageIdHeader: m.messageIdHeader ?? null,
    searchHead: searchHead({
      subject: m.subject,
      fromName: m.fromName,
      fromAddress: m.fromAddress,
      to: m.to,
      cc: m.cc,
      snippet: m.snippet,
    }),
  };
  await db.emailMessage.upsert({
    where: { accountId_folder_providerId: { accountId, folder, providerId: m.providerId } },
    create: {
      accountId,
      folder,
      providerId: m.providerId,
      ...data,
      snippet: m.snippet,
      hasAttachments: m.hasAttachments,
      references: m.references ?? null,
    },
    // Não apagar o snippet/anexos que já foram calculados ao abrir a mensagem.
    update: {
      ...data,
      ...(m.snippet ? { snippet: m.snippet } : {}),
      ...(m.hasAttachments ? { hasAttachments: true } : {}),
    },
  });
}

/** Cria ou atualiza as mensagens de uma pasta. Nunca apaga nada. */
export async function upsertMessages(
  db: StoreDb,
  accountId: string,
  folder: Folder,
  fresh: SyncedMessage[],
) {
  for (const m of fresh) await upsertOne(db, accountId, folder, m);
}

/** Sincronização completa: tira as mensagens que já não estão na pasta (movidas/apagadas noutro sítio). */
export async function pruneFolder(
  db: StoreDb,
  accountId: string,
  folder: Folder,
  fresh: SyncedMessage[],
) {
  if (!fresh.length) {
    await db.emailMessage.deleteMany({ where: { accountId, folder } });
    return;
  }
  const ids = new Set(fresh.map((m) => m.providerId));
  const oldest = fresh.reduce(
    (d, m) => (m.receivedAt < d ? m.receivedAt : d),
    fresh[0]!.receivedAt,
  );
  const stale = await db.emailMessage.findMany({
    where: { accountId, folder, receivedAt: { gte: oldest } },
    select: { id: true, providerId: true },
  });
  const gone = stale.filter((x) => !ids.has(x.providerId)).map((x) => x.id);
  if (gone.length) await db.emailMessage.deleteMany({ where: { id: { in: gone } } });
}

/**
 * Aplica o que mudou desde a última marca. Só apaga os IDs que o servidor disse
 * que foram apagados; nunca "o que não apareceu".
 * Se a mensagem mudou de pasta, o registo antigo é movido (o corpo e as imagens já descarregados ficam).
 */
export async function applyDelta(
  db: StoreDb,
  accountId: string,
  delta: { upserts: DeltaMessage[]; removed: string[] },
): Promise<{ upserted: number; removed: number }> {
  let removed = 0;
  if (delta.removed.length) {
    removed = (
      await db.emailMessage.deleteMany({
        where: { accountId, providerId: { in: delta.removed } },
      })
    ).count;
  }
  if (!delta.upserts.length) return { upserted: 0, removed };

  const existing = await db.emailMessage.findMany({
    where: { accountId, providerId: { in: delta.upserts.map((u) => u.message.providerId) } },
    select: { id: true, folder: true, providerId: true },
  });
  for (const { folder, message } of delta.upserts) {
    const mine = existing.filter((r) => r.providerId === message.providerId);
    const elsewhere = mine.filter((r) => r.folder !== folder);
    let drop = elsewhere;
    if (!mine.some((r) => r.folder === folder) && elsewhere.length) {
      const [keep, ...rest] = elsewhere;
      await db.emailMessage.update({ where: { id: keep!.id }, data: { folder } });
      drop = rest;
    }
    if (drop.length) {
      await db.emailMessage.deleteMany({ where: { id: { in: drop.map((r) => r.id) } } });
    }
    await upsertOne(db, accountId, folder, message);
  }
  return { upserted: delta.upserts.length, removed };
}
