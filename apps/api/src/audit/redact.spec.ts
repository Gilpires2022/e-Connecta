import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { maskEmail, redact } from './redact';

describe('redact', () => {
  it('mascara um e-mail', () => {
    assert.equal(maskEmail('Falha em gilberto@exemplo.pt agora'), 'Falha em g***@exemplo.pt agora');
  });

  it('mascara vários e-mails', () => {
    assert.equal(redact('a@b.pt, carlos@x.com'), 'a***@b.pt, c***@x.com');
  });

  it('esconde tokens e palavras-passe', () => {
    assert.equal(redact('access_token=abc123 ok'), 'access_token=[oculto] ok');
    assert.equal(redact('password: segredo'), 'password: [oculto]');
    assert.equal(redact('{"refreshToken":"xyz"}'), '{"refreshToken":"[oculto]"}');
  });

  it('esconde Bearer e cookies', () => {
    assert.ok(!redact('Authorization: Bearer abc.def-123').includes('abc.def'));
    assert.ok(!redact('cookie=sessao123').includes('sessao123'));
  });

  it('não altera texto normal', () => {
    const t = 'Pasta inbox de 3 contas sincronizada em 120 ms';
    assert.equal(redact(t), t);
  });
});
