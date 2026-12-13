import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { activeVersion, open, seal, versionOf } from './vault';

const NAMES = [
  'CREDENTIALS_ENCRYPTION_KEY',
  'CREDENTIALS_ENCRYPTION_KEY_V2',
  'CREDENTIALS_ENCRYPTION_KEY_V3',
  'CREDENTIALS_ACTIVE_KEY_VERSION',
] as const;

const newKey = () => randomBytes(32).toString('base64');

/** Adultera um byte da parte 2 (tag) ou 3 (dados) de uma credencial cifrada. */
function tamper(sealed: string, part: 2 | 3): string {
  const parts = sealed.split('.');
  const buf = Buffer.from(parts[part]!, 'base64');
  buf[0] = buf[0]! ^ 0xff;
  parts[part] = buf.toString('base64');
  return parts.join('.');
}

describe('vault', () => {
  let saved: Record<string, string | undefined>;

  beforeEach(() => {
    saved = Object.fromEntries(NAMES.map((n) => [n, process.env[n]]));
    for (const n of NAMES) delete process.env[n];
    process.env.CREDENTIALS_ENCRYPTION_KEY = newKey();
  });

  afterEach(() => {
    for (const n of NAMES) {
      if (saved[n] === undefined) delete process.env[n];
      else process.env[n] = saved[n];
    }
  });

  it('cifra e decifra com a versão 1 por omissão', () => {
    const value = { username: 'gilberto@exemplo.pt', password: 'p@ss ção ✓ 日本' };
    const sealed = seal(value);
    assert.match(sealed, /^v1\./);
    assert.equal(sealed.split('.').length, 4);
    assert.deepEqual(open(sealed), value);
  });

  it('usa um IV novo em cada cifra', () => {
    const a = seal({ x: 1 });
    const b = seal({ x: 1 });
    assert.notEqual(a, b);
    assert.deepEqual(open(a), open(b));
  });

  it('não deixa o texto original à vista', () => {
    assert.ok(!seal({ password: 'segredo-visivel' }).includes('segredo-visivel'));
  });

  it('cifra com a versão ativa (v2)', () => {
    process.env.CREDENTIALS_ENCRYPTION_KEY_V2 = newKey();
    process.env.CREDENTIALS_ACTIVE_KEY_VERSION = '2';
    const sealed = seal({ a: 1 });
    assert.match(sealed, /^v2\./);
    assert.equal(versionOf(sealed), 2);
    assert.deepEqual(open(sealed), { a: 1 });
  });

  it('rotação: credenciais v1 continuam a abrir depois de a v2 passar a ativa', () => {
    const old = seal({ token: 'antigo' });
    process.env.CREDENTIALS_ENCRYPTION_KEY_V2 = newKey();
    process.env.CREDENTIALS_ACTIVE_KEY_VERSION = '2';
    assert.deepEqual(open(old), { token: 'antigo' });
    const fresh = seal(open(old));
    assert.match(fresh, /^v2\./);
    assert.deepEqual(open(fresh), { token: 'antigo' });
  });

  it('chave errada não decifra', () => {
    const sealed = seal({ a: 1 });
    process.env.CREDENTIALS_ENCRYPTION_KEY = newKey();
    assert.throws(() => open(sealed));
  });

  it('dados adulterados são recusados', () => {
    assert.throws(() => open(tamper(seal({ a: 1 }), 3)));
  });

  it('tag adulterada é recusada', () => {
    assert.throws(() => open(tamper(seal({ a: 1 }), 2)));
  });

  it('trocar o prefixo da versão é recusado', () => {
    const sealed = seal({ a: 1 });
    process.env.CREDENTIALS_ENCRYPTION_KEY_V2 = newKey();
    assert.throws(() => open(sealed.replace(/^v1\./, 'v2.')));
  });

  it('versão sem chave configurada dá erro claro', () => {
    const sealed = seal({ a: 1 }).replace(/^v1\./, 'v3.');
    assert.throws(() => open(sealed), /CREDENTIALS_ENCRYPTION_KEY_V3 em falta/);
  });

  it('versão ativa sem chave configurada impede cifrar', () => {
    process.env.CREDENTIALS_ACTIVE_KEY_VERSION = '2';
    assert.throws(() => seal({ a: 1 }), /CREDENTIALS_ENCRYPTION_KEY_V2 em falta/);
  });

  it('chave com tamanho errado é recusada', () => {
    process.env.CREDENTIALS_ENCRYPTION_KEY = randomBytes(16).toString('base64');
    assert.throws(() => seal({ a: 1 }), /32 bytes/);
  });

  it('formato desconhecido é recusado', () => {
    assert.throws(() => open('v1.abc'), /formato desconhecido/);
    assert.throws(() => open('sem-prefixo'), /formato desconhecido/);
    assert.throws(() => open('x1.aa.bb.cc'), /formato desconhecido/);
  });

  it('versionOf lê o prefixo', () => {
    assert.equal(versionOf('v1.a.b.c'), 1);
    assert.equal(versionOf('v12.a.b.c'), 12);
    assert.throws(() => versionOf('abc'), /formato desconhecido/);
  });

  it('activeVersion: omissão 1 e valores inválidos recusados', () => {
    assert.equal(activeVersion(), 1);
    process.env.CREDENTIALS_ACTIVE_KEY_VERSION = '';
    assert.equal(activeVersion(), 1);
    for (const bad of ['0', '-1', '1.5', 'abc']) {
      process.env.CREDENTIALS_ACTIVE_KEY_VERSION = bad;
      assert.throws(() => activeVersion(), /inválida/, `valor "${bad}"`);
    }
    process.env.CREDENTIALS_ACTIVE_KEY_VERSION = '3';
    assert.equal(activeVersion(), 3);
  });
});
