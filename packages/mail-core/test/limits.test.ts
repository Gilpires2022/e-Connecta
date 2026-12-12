import { describe, expect, it } from 'vitest';
import { MAIL_LIMITS } from '../src/index.js';

describe('MAIL_LIMITS', () => {
  it('tem os valores da especificação', () => {
    expect(MAIL_LIMITS.attachmentBytes).toBe(50 * 1024 * 1024);
    expect(MAIL_LIMITS.messageBytes).toBe(75 * 1024 * 1024);
    expect(MAIL_LIMITS.autoPreviewBytes).toBe(25 * 1024 * 1024);
  });

  it('mantém a ordem lógica entre limites', () => {
    expect(MAIL_LIMITS.autoPreviewBytes).toBeLessThan(MAIL_LIMITS.attachmentBytes);
    expect(MAIL_LIMITS.attachmentBytes).toBeLessThan(MAIL_LIMITS.messageBytes);
  });
});
