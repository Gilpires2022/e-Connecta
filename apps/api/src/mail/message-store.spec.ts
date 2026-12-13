import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { applyDelta, pruneFolder, upsertMessages, type StoreDb } from './message-store';
import type { SyncedMessage } from './types';

type Where = Record<string, unknown>;
type Row = {
  id: string;
  accountId: string;
  folder: string;
  providerId: string;
  receivedAt: Date;
} & Record<string, unknown>;

function matches(row: Row, where: Where): boolean {
  return Object.entries(where).every(([k, v]) => {
    const val = row[k];
    if (v && typeof v === 'object' && 'in' in v) return (v as { in: unknown[] }).in.includes(val);
    if (v && typeof v === 'object' && 'gte' in v) return (val as Date) >= (v as { gte: Date }).gte;
    return val === v;
  });
}

/** Base simulada em memória, só com o que o message-store usa. */
function fakeDb(initial: Row[]) {
  const rows: Row[] = [...initial];
  let seq = 0;
  const emailMessage = {
    findMany: async (a: { where: Where }) =>
      rows.filter((r) => matches(r, a.where)).map((r) => ({ ...r })),
    deleteMany: async (a: { where: Where }) => {
      const gone = rows.filter((r) => matches(r, a.where));
      for (const r of gone) rows.splice(rows.indexOf(r), 1);
      return { count: gone.length };
    },
    update: async (a: { where: { id: string }; data: Record<string, unknown> }) => {
      const r = rows.find((x) => x.id === a.where.id);
      if (!r) throw new Error('registo inexistente');
      const clash = rows.some(
        (x) =>
          x !== r &&
          x.accountId === r.accountId &&
          x.providerId === r.providerId &&
          x.folder === a.data.folder,
      );
      if (clash) throw new Error('chave única violada');
      Object.assign(r, a.data);
      return r;
    },
    upsert: async (a: {
      where: {
        accountId_folder_providerId: { accountId: string; folder: string; providerId: string };
      };
      create: Record<string, unknown>;
      update: Record<string, unknown>;
    }) => {
      const k = a.where.accountId_folder_providerId;
      const r = rows.find(
        (x) =>
          x.accountId === k.accountId && x.folder === k.folder && x.providerId === k.providerId,
      );
      if (r) Object.assign(r, a.update);
      else rows.push({ id: `n${++seq}`, ...a.create } as Row);
    },
  };
  return { db: { emailMessage } as unknown as StoreDb, rows };
}

const A = 'acc1';
const row = (id: string, folder: string, providerId: string, extra: Record<string, unknown> = {}) =>
  ({
    id,
    accountId: A,
    folder,
    providerId,
    receivedAt: new Date('2026-12-10T10:00:00Z'),
    bodyHtml: null,
    ...extra,
  }) as Row;
const msg = (
  providerId: string,
  iso = '2026-12-12T10:00:00Z',
  extra: Partial<SyncedMessage> = {},
) =>
  ({
    providerId,
    to: [],
    cc: [],
    subject: `Assunto ${providerId}`,
    snippet: 'olá',
    receivedAt: new Date(iso),
    isRead: false,
    isStarred: false,
    hasAttachments: false,
    ...extra,
  }) as SyncedMessage;
const ids = (rows: Row[]) => rows.map((r) => r.id).sort();

describe('applyDelta', () => {
  it('sem alterações não faz nada', async () => {
    const { db, rows } = fakeDb([row('r1', 'inbox', 'a')]);
    assert.deepEqual(await applyDelta(db, A, { upserts: [], removed: [] }), {
      upserted: 0,
      removed: 0,
    });
    assert.deepEqual(ids(rows), ['r1']);
  });

  it('apaga só os IDs removidos, em todas as pastas e só da conta certa', async () => {
    const { db, rows } = fakeDb([
      row('r1', 'inbox', 'a'),
      row('r2', 'sent', 'a'),
      row('r3', 'inbox', 'b'),
      row('r4', 'inbox', 'a', { accountId: 'outra' }),
    ]);
    const r = await applyDelta(db, A, { upserts: [], removed: ['a'] });
    assert.equal(r.removed, 2);
    assert.deepEqual(ids(rows), ['r3', 'r4']);
  });

  it('cria mensagens novas na pasta indicada', async () => {
    const { db, rows } = fakeDb([]);
    await applyDelta(db, A, { upserts: [{ folder: 'inbox', message: msg('n') }], removed: [] });
    assert.equal(rows.length, 1);
    assert.equal(rows[0]!.folder, 'inbox');
    assert.equal(rows[0]!.providerId, 'n');
    assert.equal(rows[0]!.subject, 'Assunto n');
  });

  it('mudança de pasta move o registo e guarda o corpo já descarregado', async () => {
    const { db, rows } = fakeDb([
      row('r1', 'inbox', 'a', { bodyHtml: '<p>corpo</p>', isRead: true }),
    ]);
    await applyDelta(db, A, { upserts: [{ folder: 'archive', message: msg('a') }], removed: [] });
    assert.equal(rows.length, 1);
    assert.equal(rows[0]!.id, 'r1');
    assert.equal(rows[0]!.folder, 'archive');
    assert.equal(rows[0]!.bodyHtml, '<p>corpo</p>');
    assert.equal(rows[0]!.isRead, false);
  });

  it('retira registos de outras pastas quando já existe na pasta certa', async () => {
    const { db, rows } = fakeDb([row('r1', 'inbox', 'a'), row('r2', 'archive', 'a')]);
    await applyDelta(db, A, { upserts: [{ folder: 'archive', message: msg('a') }], removed: [] });
    assert.deepEqual(ids(rows), ['r2']);
  });

  it('não mexe nas mensagens de outra conta', async () => {
    const { db, rows } = fakeDb([row('x1', 'inbox', 'a', { accountId: 'outra' })]);
    await applyDelta(db, A, { upserts: [{ folder: 'archive', message: msg('a') }], removed: [] });
    assert.equal(rows.length, 2);
    assert.equal(rows.find((r) => r.id === 'x1')!.folder, 'inbox');
  });
});

describe('pruneFolder', () => {
  it('tira as recentes que já não estão no servidor e guarda as mais antigas', async () => {
    const { db, rows } = fakeDb([
      row('r1', 'inbox', 'x', { receivedAt: new Date('2026-12-12T10:00:00Z') }),
      row('r2', 'inbox', 'gone', { receivedAt: new Date('2026-12-12T09:00:00Z') }),
      row('r3', 'inbox', 'old', { receivedAt: new Date('2026-12-01T10:00:00Z') }),
      row('r4', 'archive', 'gone2', { receivedAt: new Date('2026-12-12T09:00:00Z') }),
    ]);
    await pruneFolder(db, A, 'inbox', [
      msg('x', '2026-12-12T10:00:00Z'),
      msg('y', '2026-12-11T10:00:00Z'),
    ]);
    assert.deepEqual(ids(rows), ['r1', 'r3', 'r4']);
  });

  it('pasta vazia no servidor limpa só essa pasta, nessa conta', async () => {
    const { db, rows } = fakeDb([
      row('r1', 'inbox', 'a'),
      row('r2', 'sent', 'b'),
      row('r3', 'inbox', 'c', { accountId: 'outra' }),
    ]);
    await pruneFolder(db, A, 'inbox', []);
    assert.deepEqual(ids(rows), ['r2', 'r3']);
  });
});

describe('upsertMessages', () => {
  it('não apaga o snippet já calculado quando o servidor devolve vazio', async () => {
    const { db, rows } = fakeDb([row('r1', 'inbox', 'a', { snippet: 'antigo' })]);
    await upsertMessages(db, A, 'inbox', [msg('a', '2026-12-12T10:00:00Z', { snippet: '' })]);
    assert.equal(rows.length, 1);
    assert.equal(rows[0]!.snippet, 'antigo');
  });
});
