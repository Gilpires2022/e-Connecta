import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { redisConnection } from './redis';

describe('redisConnection', () => {
  it('usa a porta 6379 e a base 0 por omissão', () => {
    const c = redisConnection('redis://localhost') as Record<string, unknown>;
    assert.equal(c.host, 'localhost');
    assert.equal(c.port, 6379);
    assert.equal(c.db, 0);
    assert.equal(c.tls, undefined);
  });

  it('lê palavra-passe, porta e base do URL', () => {
    const c = redisConnection('redis://:s%40nha@cache:6380/2') as Record<string, unknown>;
    assert.equal(c.host, 'cache');
    assert.equal(c.port, 6380);
    assert.equal(c.password, 's@nha');
    assert.equal(c.db, 2);
  });

  it('rediss:// ativa TLS', () => {
    const c = redisConnection('rediss://cache:6380') as Record<string, unknown>;
    assert.deepEqual(c.tls, {});
  });

  it('o Worker exige maxRetriesPerRequest nulo', () => {
    const c = redisConnection('redis://localhost') as Record<string, unknown>;
    assert.equal(c.maxRetriesPerRequest, null);
  });
});
