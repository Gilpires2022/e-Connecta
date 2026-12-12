import { describe, expect, it } from 'vitest';
import { threadKeys } from '../src/index.js';

describe('threadKeys', () => {
  it('devolve só o messageId quando não há cabeçalhos de resposta', () => {
    expect(threadKeys({ messageId: '<a@x>' })).toEqual(['<a@x>']);
  });

  it('inclui inReplyTo e references', () => {
    expect(
      threadKeys({
        messageId: '<c@x>',
        inReplyTo: '<b@x>',
        references: ['<a@x>', '<b@x>'],
      }),
    ).toEqual(['<c@x>', '<b@x>', '<a@x>']);
  });

  it('não repete chaves', () => {
    const keys = threadKeys({
      messageId: '<b@x>',
      inReplyTo: '<a@x>',
      references: ['<a@x>', '<a@x>'],
    });
    expect(keys).toEqual(['<b@x>', '<a@x>']);
  });

  it('não usa o assunto para ligar conversas', () => {
    const a = threadKeys({ messageId: '<1@x>' });
    const b = threadKeys({ messageId: '<2@x>' });
    expect(a.some((k) => b.includes(k))).toBe(false);
  });
});
