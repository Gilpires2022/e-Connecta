import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { currentHistoryId, readHistory, type Get } from './gmail-history';

describe('gmail-history', () => {
  it('junta páginas e separa apagadas das alteradas', async () => {
    const pages: Record<string, unknown> = {
      first: {
        history: [
          { messagesAdded: [{ message: { id: 'a' } }] },
          { labelsAdded: [{ message: { id: 'b' } }] },
        ],
        nextPageToken: 't2',
        historyId: '110',
      },
      t2: {
        history: [
          { messagesDeleted: [{ message: { id: 'a' } }] },
          { labelsRemoved: [{ message: { id: 'c' } }] },
        ],
        historyId: '120',
      },
    };
    const get = (async (path: string) => {
      const token = new URL('http://x' + path).searchParams.get('pageToken') ?? 'first';
      return pages[token];
    }) as Get;

    const r = await readHistory(get, '100');
    assert.equal(r.ok, true);
    if (r.ok) {
      assert.deepEqual([...r.delta.changed].sort(), ['b', 'c']);
      assert.deepEqual(r.delta.removed, ['a']);
      assert.equal(r.delta.historyId, '120');
    }
  });

  it('sem alterações mantém o historyId recebido', async () => {
    const get = (async () => ({ historyId: '105' })) as Get;
    const r = await readHistory(get, '100');
    assert.deepEqual(r, { ok: true, delta: { changed: [], removed: [], historyId: '105' } });
  });

  it('historyId antigo (404) pede sincronização completa', async () => {
    const get = (async () => {
      throw new Error('Gmail: Requested entity was not found.');
    }) as Get;
    assert.deepEqual(await readHistory(get, '1'), { ok: false, reason: 'expired' });
  });

  it('outros erros propagam-se', async () => {
    const get = (async () => {
      throw new Error('Gmail: Rate Limit Exceeded');
    }) as Get;
    await assert.rejects(readHistory(get, '1'), /Rate Limit/);
  });

  it('páginas a mais pedem sincronização completa', async () => {
    const get = (async () => ({ history: [], nextPageToken: 'x', historyId: '2' })) as Get;
    assert.deepEqual(await readHistory(get, '1', 3), { ok: false, reason: 'too-large' });
  });

  it('currentHistoryId lê /profile', async () => {
    const get = (async (path: string) => {
      assert.equal(path, '/profile');
      return { historyId: '777' };
    }) as Get;
    assert.equal(await currentHistoryId(get), '777');
  });
});
