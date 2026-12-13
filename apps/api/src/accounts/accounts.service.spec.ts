import { NotFoundException } from '@nestjs/common';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AccountsService } from './accounts.service';

type Where = Record<string, unknown>;

function fakeDb(accountCount: number) {
  const calls: string[] = [];
  const db = {
    emailAccount: {
      deleteMany: async (a: { where: Where }) => {
        calls.push(`conta:${JSON.stringify(a.where)}`);
        return { count: accountCount };
      },
    },
    syncState: {
      deleteMany: async (a: { where: Where }) => {
        calls.push(`marcas:${JSON.stringify(a.where)}`);
        return { count: 2 };
      },
    },
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>) => fn(db),
  };
  return { db, calls };
}

describe('AccountsService.remove', () => {
  it('apaga a conta e as marcas dessa conta', async () => {
    const { db, calls } = fakeDb(1);
    const svc = new AccountsService(db as never);
    await svc.remove('u1', 'a1');
    assert.deepEqual(calls, ['conta:{"id":"a1","userId":"u1"}', 'marcas:{"accountId":"a1"}']);
  });

  it('conta de outro utilizador: erro e as marcas ficam intactas', async () => {
    const { db, calls } = fakeDb(0);
    const svc = new AccountsService(db as never);
    await assert.rejects(svc.remove('u2', 'a1'), NotFoundException);
    assert.deepEqual(calls, ['conta:{"id":"a1","userId":"u2"}']);
  });
});
