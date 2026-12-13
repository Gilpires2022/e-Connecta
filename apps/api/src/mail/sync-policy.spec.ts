import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FULL_SYNC_EVERY_MS, needsFullSync } from './sync-policy';

const now = new Date('2026-12-13T12:00:00Z');
const ago = (ms: number) => new Date(now.getTime() - ms);

describe('needsFullSync', () => {
  it('sem estado pede sincronização completa', () => {
    assert.equal(needsFullSync({}, now), true);
  });

  it('sem historyId ou sem data da última completa pede completa', () => {
    assert.equal(needsFullSync({ historyId: null, lastFullAt: ago(1000) }, now), true);
    assert.equal(needsFullSync({ historyId: '10', lastFullAt: null }, now), true);
  });

  it('completa recente: usa o delta', () => {
    assert.equal(needsFullSync({ historyId: '10', lastFullAt: ago(60 * 60 * 1000) }, now), false);
  });

  it('completa com 24 h ou mais: reconcilia', () => {
    assert.equal(
      needsFullSync({ historyId: '10', lastFullAt: ago(FULL_SYNC_EVERY_MS) }, now),
      true,
    );
    assert.equal(
      needsFullSync({ historyId: '10', lastFullAt: ago(FULL_SYNC_EVERY_MS + 1) }, now),
      true,
    );
  });

  it('data no futuro (relógio mudado) pede completa', () => {
    assert.equal(needsFullSync({ historyId: '10', lastFullAt: ago(-5000) }, now), true);
  });
});
