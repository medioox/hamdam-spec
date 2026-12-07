// Loads .env (created from .env.example if missing) without overriding real env vars.
import { existsSync, readFileSync, copyFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function loadEnv() {
  const envFile = path.join(root, '.env');
  if (!existsSync(envFile)) copyFileSync(path.join(root, '.env.example'), envFile);
  const env = { ...process.env };
  for (const line of readFileSync(envFile, 'utf8').split('\n')) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m && env[m[1]] === undefined) env[m[1]] = m[2];
  }
  return env;
}

/** Same DB server, database name + "_test". */
export function testDatabaseUrl(url) {
  const u = new URL(url);
  u.pathname = `${u.pathname.replace(/\/$/, '')}_test`;
  return u.toString();
}
