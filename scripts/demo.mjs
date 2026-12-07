#!/usr/bin/env node
// One-command demo: migrate DB, start API + workers with mock Telegram/Meta, open http://localhost:PORT/demo
import { spawn, execSync } from 'node:child_process';
import { existsSync, readFileSync, copyFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envFile = path.join(root, '.env');
if (!existsSync(envFile)) copyFileSync(path.join(root, '.env.example'), envFile);

const env = { ...process.env };
for (const line of readFileSync(envFile, 'utf8').split('\n')) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
  if (m && env[m[1]] === undefined) env[m[1]] = m[2];
}
Object.assign(env, {
  DEMO_MODE: 'true',
  TELEGRAM_DRIVER: 'mock',
  META_DRIVER: 'mock',
  NODE_ENV: 'development',
});
env.META_CONTAINER_POLL_INTERVAL_MS ??= '500';

console.log('› applying database migrations');
execSync('pnpm --filter @hamdam/db exec prisma migrate deploy', {
  cwd: root,
  env,
  stdio: 'inherit',
});

const procs = [
  ['api', path.join(root, 'apps/api/dist/main.js')],
  ['workers', path.join(root, 'apps/workers/dist/main.js')],
].map(([name, file]) => {
  const p = spawn(process.execPath, [file], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const prefix = (s) =>
    s
      .toString()
      .split('\n')
      .filter(Boolean)
      .forEach((l) => process.stdout.write(`[${name}] ${l}\n`));
  p.stdout.on('data', prefix);
  p.stderr.on('data', prefix);
  p.on('exit', (code) => {
    console.log(`[${name}] exited with ${code}`);
    process.exit(code ?? 1);
  });
  return p;
});

const url = `http://localhost:${env.PORT || 3000}/demo`;
setTimeout(() => console.log(`\n  ▶ Hamdam demo: ${url}\n`), 2500);
const stop = () => procs.forEach((p) => p.kill('SIGTERM'));
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
