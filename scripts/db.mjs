#!/usr/bin/env node
// Apply migrations to the dev database and to the test database (<db>_test, created if missing).
import { execSync } from 'node:child_process';
import { loadEnv, root, testDatabaseUrl } from './env.mjs';

const env = loadEnv();
const migrate = (url, label) => {
  console.log(`› migrate ${label}: ${url.replace(/:[^:@/]+@/, ':***@')}`);
  execSync('pnpm --filter @hamdam/db exec prisma migrate deploy', {
    cwd: root,
    env: { ...env, DATABASE_URL: url },
    stdio: 'inherit',
  });
};

const which = process.argv[2] ?? 'all';
if (which === 'dev' || which === 'all') migrate(env.DATABASE_URL, 'dev');
if (which === 'test' || which === 'all') {
  const testUrl = env.TEST_DATABASE_URL ?? testDatabaseUrl(env.DATABASE_URL);
  const admin = new URL(env.DATABASE_URL);
  const name = new URL(testUrl).pathname.slice(1);
  try {
    // create the test DB if missing (needs CREATEDB; docker compose user has it)
    execSync(
      `pnpm --filter @hamdam/db exec prisma db execute --stdin --url "${admin.toString()}"`,
      { cwd: root, env, input: `CREATE DATABASE "${name}";`, stdio: ['pipe', 'ignore', 'ignore'] },
    );
    console.log(`› created database ${name}`);
  } catch {
    /* already exists */
  }
  migrate(testUrl, 'test');
}
