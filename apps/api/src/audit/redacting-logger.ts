import { ConsoleLogger } from '@nestjs/common';
import { redact } from './redact';

function clean(m: unknown): unknown {
  if (typeof m === 'string') return redact(m);
  if (m instanceof Error) return redact(m.stack ?? m.message);
  if (m && typeof m === 'object') {
    try {
      return JSON.parse(redact(JSON.stringify(m))) as unknown;
    } catch {
      return m;
    }
  }
  return m;
}

/** Logger da API: tudo o que sai para a consola passa primeiro pela redação. */
export class RedactingLogger extends ConsoleLogger {
  override log(message: unknown, ...rest: unknown[]) {
    super.log(clean(message), ...rest.map(clean));
  }
  override error(message: unknown, ...rest: unknown[]) {
    super.error(clean(message), ...rest.map(clean));
  }
  override warn(message: unknown, ...rest: unknown[]) {
    super.warn(clean(message), ...rest.map(clean));
  }
  override debug(message: unknown, ...rest: unknown[]) {
    super.debug(clean(message), ...rest.map(clean));
  }
  override verbose(message: unknown, ...rest: unknown[]) {
    super.verbose(clean(message), ...rest.map(clean));
  }
  override fatal(message: unknown, ...rest: unknown[]) {
    super.fatal(clean(message), ...rest.map(clean));
  }
}
