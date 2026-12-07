import { z } from 'zod';

const bool = z
  .enum(['true', 'false', '1', '0'])
  .default('false')
  .transform((v) => v === 'true' || v === '1');

const csv = z
  .string()
  .default('')
  .transform((v) =>
    v
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );

const base64Key32 = z.string().refine((v) => Buffer.from(v, 'base64').length === 32, {
  message: 'must be base64 encoding of exactly 32 bytes (openssl rand -base64 32)',
});

export const configSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    PORT: z.coerce.number().int().positive().default(3000),
    PUBLIC_BASE_URL: z.string().url(),

    DATABASE_URL: z.string().url(),
    REDIS_URL: z.string().url(),

    INGEST_HMAC_SECRET: z.string().min(32, 'must be at least 32 characters'),
    INGEST_MAX_SKEW_SECONDS: z.coerce.number().int().positive().default(300),
    ADMIN_API_KEY: z.string().min(24, 'must be at least 24 characters'),
    TOKEN_ENCRYPTION_KEY: base64Key32,

    STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
    STORAGE_LOCAL_DIR: z.string().default('./var/storage'),
    STORAGE_SIGNING_SECRET: z.string().min(32, 'must be at least 32 characters'),
    SIGNED_URL_TTL_SECONDS: z.coerce.number().int().positive().default(3600),
    S3_ENDPOINT: z.string().url().optional(),
    S3_REGION: z.string().default('auto'),
    S3_BUCKET: z.string().optional(),
    S3_ACCESS_KEY_ID: z.string().optional(),
    S3_SECRET_ACCESS_KEY: z.string().optional(),

    TELEGRAM_DRIVER: z.enum(['mock', 'live']).default('mock'),
    TELEGRAM_BOT_TOKEN: z.string().optional(),
    TELEGRAM_REVIEW_CHAT_ID: z.string().min(1),
    TELEGRAM_EDITOR_USER_IDS: csv,
    TELEGRAM_WEBHOOK_SECRET: z.string().min(16, 'must be at least 16 characters'),

    META_DRIVER: z.enum(['mock', 'live']).default('mock'),
    META_GRAPH_VERSION: z.string().default('v21.0'),
    META_CONTAINER_POLL_MAX: z.coerce.number().int().positive().default(10),
    META_CONTAINER_POLL_INTERVAL_MS: z.coerce.number().int().nonnegative().default(3000),

    CAPTION_MAX_CHARS: z.coerce.number().int().positive().default(500),
    RENDER_CONCURRENCY: z.coerce.number().int().positive().default(2),
    WORKER_QUEUES: csv,
    DEMO_MODE: bool,
  })
  .superRefine((c, ctx) => {
    if (c.STORAGE_DRIVER === 's3') {
      for (const k of [
        'S3_ENDPOINT',
        'S3_BUCKET',
        'S3_ACCESS_KEY_ID',
        'S3_SECRET_ACCESS_KEY',
      ] as const) {
        if (!c[k])
          ctx.addIssue({ code: 'custom', path: [k], message: 'required when STORAGE_DRIVER=s3' });
      }
    }
    if (c.TELEGRAM_DRIVER === 'live' && !c.TELEGRAM_BOT_TOKEN) {
      ctx.addIssue({
        code: 'custom',
        path: ['TELEGRAM_BOT_TOKEN'],
        message: 'required when TELEGRAM_DRIVER=live',
      });
    }
    if (c.NODE_ENV === 'production' && c.DEMO_MODE) {
      ctx.addIssue({ code: 'custom', path: ['DEMO_MODE'], message: 'must be false in production' });
    }
  });

export type AppConfig = z.infer<typeof configSchema>;

export class ConfigError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Invalid configuration:\n${issues.map((i) => `  - ${i}`).join('\n')}`);
    this.name = 'ConfigError';
  }
}

/** Parse and validate env. Throws ConfigError listing every missing/invalid variable. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const result = configSchema.safeParse(env);
  if (!result.success) {
    const issues = result.error.issues.map((i) => {
      const key = i.path.join('.') || '(root)';
      const missing = i.code === 'invalid_type' && i.received === 'undefined';
      return missing ? `${key}: missing (required)` : `${key}: ${i.message}`;
    });
    throw new ConfigError(issues);
  }
  return result.data;
}

/** For process entrypoints: load config or print a clear error and exit(1). */
export function loadConfigOrExit(env: NodeJS.ProcessEnv = process.env): AppConfig {
  try {
    return loadConfig(env);
  } catch (e) {
    if (e instanceof ConfigError) {
      process.stderr.write(`${e.message}\nSee .env.example for documentation.\n`);
      process.exit(1);
    }
    throw e;
  }
}
