// Default env for tests. CI overrides DATABASE_URL / REDIS_URL via service containers.
const defaults: Record<string, string> = {
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  PUBLIC_BASE_URL: 'http://localhost:3999',
  DATABASE_URL: 'postgresql://hamdam:hamdam@localhost:5432/hamdam_test',
  REDIS_URL: 'redis://localhost:6379/15',
  INGEST_HMAC_SECRET: 'test-ingest-secret-0123456789abcdef',
  ADMIN_API_KEY: 'test-admin-key-0123456789ab',
  TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  STORAGE_DRIVER: 'local',
  STORAGE_LOCAL_DIR: './var/test-storage',
  STORAGE_SIGNING_SECRET: 'test-storage-signing-secret-000000',
  TELEGRAM_DRIVER: 'mock',
  TELEGRAM_REVIEW_CHAT_ID: '-100777',
  TELEGRAM_EDITOR_USER_IDS: '1001',
  TELEGRAM_WEBHOOK_SECRET: 'test-telegram-secret',
  META_DRIVER: 'mock',
  META_CONTAINER_POLL_INTERVAL_MS: '0',
  DEMO_MODE: 'true',
};
for (const [k, v] of Object.entries(defaults)) {
  if (process.env[k] === undefined) process.env[k] = v;
}
