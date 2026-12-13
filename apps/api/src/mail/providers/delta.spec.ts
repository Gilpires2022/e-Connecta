import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { folderOfLabels, isDeltaProvider } from './delta';
import { GmailProvider } from './gmail';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function mockGmail(routes: Record<string, { status?: number; body: unknown }>) {
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input);
    const key = Object.keys(routes).find((k) => url.includes(k));
    if (!key) throw new Error(`rota não simulada: ${url}`);
    const r = routes[key]!;
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200 });
  }) as typeof fetch;
}

const msg = (id: string, labelIds: string[]) => ({
  id,
  threadId: `t${id}`,
  labelIds,
  snippet: 'olá &amp; tudo',
  internalDate: '1700000000000',
  payload: {
    headers: [
      { name: 'From', value: 'Ana <ana@exemplo.pt>' },
      { name: 'Subject', value: `Assunto ${id}` },
    ],
  },
});

const provider = () => new GmailProvider(async () => 'tok');

describe('folderOfLabels', () => {
  it('mapeia as etiquetas para pastas', () => {
    assert.equal(folderOfLabels(['INBOX', 'UNREAD']), 'inbox');
    assert.equal(folderOfLabels(['TRASH', 'INBOX']), 'trash');
    assert.equal(folderOfLabels(['SPAM']), 'junk');
    assert.equal(folderOfLabels(['DRAFT']), 'drafts');
    assert.equal(folderOfLabels(['SENT']), 'sent');
    assert.equal(folderOfLabels(['INBOX', 'SENT']), 'inbox');
    assert.equal(folderOfLabels(['STARRED']), 'archive');
    assert.equal(folderOfLabels([]), 'archive');
  });

  it('ignora conversas do Chat', () => {
    assert.equal(folderOfLabels(['CHAT']), null);
  });
});

describe('GmailProvider (incremental)', () => {
  it('é reconhecido como fornecedor incremental', () => {
    assert.equal(isDeltaProvider(provider()), true);
    assert.equal(isDeltaProvider({}), false);
    assert.equal(isDeltaProvider(null), false);
  });

  it('currentHistoryId lê /profile', async () => {
    mockGmail({ '/profile': { body: { historyId: '555' } } });
    assert.equal(await provider().currentHistoryId(), '555');
  });

  it('readDelta junta alteradas, apagadas e mensagens que já não existem (404)', async () => {
    mockGmail({
      '/history?': {
        body: {
          history: [
            { messagesAdded: [{ message: { id: 'a' } }] },
            { messagesDeleted: [{ message: { id: 'b' } }] },
            { labelsAdded: [{ message: { id: 'c' } }] },
            { messagesAdded: [{ message: { id: 'd' } }] },
          ],
          historyId: '200',
        },
      },
      '/messages/a?': { body: msg('a', ['INBOX', 'UNREAD']) },
      '/messages/c?': {
        status: 404,
        body: { error: { message: 'Requested entity was not found.' } },
      },
      '/messages/d?': { body: msg('d', ['CHAT']) },
    });

    const r = await provider().readDelta('100');
    assert.equal(r.ok, true);
    if (!r.ok) return;
    assert.equal(r.historyId, '200');
    assert.deepEqual([...r.removed].sort(), ['b', 'c']);
    assert.equal(r.upserts.length, 1);
    const [u] = r.upserts;
    assert.equal(u!.folder, 'inbox');
    assert.equal(u!.message.providerId, 'a');
    assert.equal(u!.message.isRead, false);
    assert.equal(u!.message.snippet, 'olá & tudo');
    assert.equal(u!.message.fromAddress, 'ana@exemplo.pt');
  });

  it('historyId antigo pede sincronização completa', async () => {
    mockGmail({
      '/history?': { status: 404, body: { error: { message: 'Requested entity was not found.' } } },
    });
    assert.deepEqual(await provider().readDelta('1'), { ok: false, reason: 'expired' });
  });

  it('outros erros propagam-se', async () => {
    mockGmail({
      '/history?': { status: 429, body: { error: { message: 'Rate Limit Exceeded' } } },
    });
    await assert.rejects(provider().readDelta('1'), /Rate Limit/);
  });
});
