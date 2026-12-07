import { describe, expect, it } from 'vitest';
import { Writable } from 'node:stream';
import { createLogger, sanitize, scrubString } from './index';

function capture() {
  const lines: string[] = [];
  const dest = new Writable({
    write(chunk, _e, cb) {
      lines.push(chunk.toString());
      cb();
    },
  });
  return { lines, dest };
}

describe('logger', () => {
  it('writes JSON lines with level label', () => {
    const { lines, dest } = capture();
    createLogger('t', { destination: dest, level: 'info' }).info({ requestId: 'r1' }, 'hello');
    const rec = JSON.parse(lines[0]!);
    expect(rec).toMatchObject({ level: 'info', msg: 'hello', requestId: 'r1', service: 't' });
  });

  it('never writes tokens', () => {
    const { lines, dest } = capture();
    const log = createLogger('t', { destination: dest, level: 'info' });
    log.info({ access_token: 'EAAB-secret', nested: { botToken: 'x' } }, 'call');
    log.info('GET https://graph.facebook.com/v21.0/me?access_token=EAAB-secret&fields=id');
    log.error({ err: new Error('failed https://api.telegram.org/bot123:ABC/sendPhoto') }, 'boom');
    const all = lines.join('\n');
    expect(all).not.toContain('EAAB-secret');
    expect(all).not.toContain('123:ABC');
  });

  it('sanitize masks secret keys and scrubs strings', () => {
    expect(sanitize({ Authorization: 'Bearer abc', url: 'x?access_token=zzz' })).toEqual({
      Authorization: '[REDACTED]',
      url: 'x?access_token=[REDACTED]',
    });
    expect(scrubString('Bearer abc.def')).toBe('Bearer [REDACTED]');
  });
});
