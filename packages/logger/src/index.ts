import pino, { Logger } from 'pino';

export type { Logger };

/** Key names whose values are never logged or returned. */
export const SECRET_KEY_PATTERN =
  /(token|secret|password|passwd|authorization|api[-_]?key|access[-_]?key|signature|cookie)/i;

const SECRET_IN_STRING = [
  /(access_token=)[^&\s"']+/gi,
  /(bot)\d+:[A-Za-z0-9_-]+/gi, // Telegram bot token in URLs
  /(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi,
];

export const REDACTED = '[REDACTED]';

/** Remove secrets embedded in free text (URLs, error messages). */
export function scrubString(s: string): string {
  return SECRET_IN_STRING.reduce((acc, re) => acc.replace(re, `$1${REDACTED}`), s);
}

/** Deep-copy a value, masking secret-looking keys and scrubbing strings. Safe for DB/log storage. */
export function sanitize<T>(value: T, depth = 0): T {
  if (depth > 8) return '[DEPTH]' as unknown as T;
  if (typeof value === 'string') return scrubString(value) as unknown as T;
  if (Array.isArray(value)) return value.map((v) => sanitize(v, depth + 1)) as unknown as T;
  if (value && typeof value === 'object') {
    if (value instanceof Error) {
      return { name: value.name, message: scrubString(value.message) } as unknown as T;
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SECRET_KEY_PATTERN.test(k) ? REDACTED : sanitize(v, depth + 1);
    }
    return out as T;
  }
  return value;
}

export interface LoggerOptions {
  level?: string;
  destination?: pino.DestinationStream;
}

/** Structured JSON logger. All objects pass through `sanitize` before being written. */
export function createLogger(name: string, opts: LoggerOptions = {}): Logger {
  return pino(
    {
      name,
      level: opts.level ?? process.env.LOG_LEVEL ?? 'info',
      base: { service: name },
      timestamp: pino.stdTimeFunctions.isoTime,
      formatters: {
        level: (label) => ({ level: label }),
        log: (obj) => sanitize(obj),
      },
      hooks: {
        logMethod(args, method) {
          const a = args.map((x) => (typeof x === 'string' ? scrubString(x) : x));
          return method.apply(this, a as Parameters<typeof method>);
        },
      },
      serializers: {
        err: (e: unknown) => {
          const err = e as Error & { code?: unknown };
          return sanitize({
            type: err?.name,
            message: err?.message,
            code: err?.code,
            stack: err?.stack,
          });
        },
      },
    },
    opts.destination,
  );
}
