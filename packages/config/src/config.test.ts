import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from './index';

export const validEnv = {
  PUBLIC_BASE_URL: 'http://localhost:3000',
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  REDIS_URL: 'redis://localhost:6379',
  INGEST_HMAC_SECRET: 'x'.repeat(32),
  ADMIN_API_KEY: 'a'.repeat(24),
  TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
  STORAGE_SIGNING_SECRET: 's'.repeat(32),
  TELEGRAM_REVIEW_CHAT_ID: '-100123',
  TELEGRAM_WEBHOOK_SECRET: 'w'.repeat(16),
};

describe('loadConfig', () => {
  it('parses a valid env with defaults', () => {
    const c = loadConfig(validEnv);
    expect(c.PORT).toBe(3000);
    expect(c.STORAGE_DRIVER).toBe('local');
    expect(c.DEMO_MODE).toBe(false);
  });

  it('fails with a clear message listing missing variables', () => {
    const { DATABASE_URL: _d, INGEST_HMAC_SECRET: _s, ...rest } = validEnv;
    expect(() => loadConfig(rest)).toThrow(ConfigError);
    try {
      loadConfig(rest);
    } catch (e) {
      const msg = (e as Error).message;
      expect(msg).toContain('DATABASE_URL: missing (required)');
      expect(msg).toContain('INGEST_HMAC_SECRET: missing (required)');
    }
  });

  it('requires S3 settings when driver is s3', () => {
    expect(() => loadConfig({ ...validEnv, STORAGE_DRIVER: 's3' })).toThrow(/S3_BUCKET: required/);
  });

  it('rejects a short encryption key', () => {
    expect(() => loadConfig({ ...validEnv, TOKEN_ENCRYPTION_KEY: 'abc' })).toThrow(
      /TOKEN_ENCRYPTION_KEY/,
    );
  });

  it('forbids demo mode in production', () => {
    expect(() => loadConfig({ ...validEnv, NODE_ENV: 'production', DEMO_MODE: 'true' })).toThrow(
      /DEMO_MODE/,
    );
  });
});
