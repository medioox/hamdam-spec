#!/usr/bin/env node
/**
 * Developer CLI for poking the running API (no demo page needed).
 *
 *   node scripts/hamdam.mjs send <file.json> [--fresh] [--edit] [--unsigned]
 *   node scripts/hamdam.mjs approve|reject|hold <versionId>
 *   node scripts/hamdam.mjs package <packageId>
 *   node scripts/hamdam.mjs connect <igUserId> <accessToken>       (mock tokens start with "mock-")
 *   node scripts/hamdam.mjs accounts
 *   node scripts/hamdam.mjs health
 */
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { loadEnv } from './env.mjs';

const env = loadEnv();
const base = process.env.API_URL ?? `http://localhost:${env.PORT || 3000}`;
const [cmd, ...args] = process.argv.slice(2);
const flag = (f) => args.includes(f);

async function call(method, path, { body, headers = {} } = {}) {
  const raw =
    body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body);
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: raw,
  });
  const text = await res.text();
  let out;
  try {
    out = JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    out = text;
  }
  console.log(`${method} ${path} → HTTP ${res.status}\n${out}`);
  return res.status;
}

const admin = { 'x-admin-key': env.ADMIN_API_KEY };

async function send() {
  const file = args.find((a) => !a.startsWith('--'));
  if (!file) throw new Error('usage: send <file.json> [--fresh] [--edit] [--unsigned]');
  const pkg = JSON.parse(readFileSync(file, 'utf8'));
  if (flag('--fresh')) {
    const n = Date.now().toString(36);
    pkg.external_id = `${pkg.external_id}-${n}`;
    pkg.slug = `${pkg.slug}-${n}`;
  }
  if (flag('--edit')) pkg.content.fa.title += ' (ویرایش)';
  // sample images point at the demo server; follow the configured port
  pkg.images = (pkg.images ?? []).map((i) => ({
    ...i,
    url: i.url.replace('http://localhost:3000', base),
  }));
  const raw = JSON.stringify(pkg);
  const ts = Math.floor(Date.now() / 1000);
  const sig = `sha256=${createHmac('sha256', env.INGEST_HMAC_SECRET).update(`${ts}.${raw}`).digest('hex')}`;
  const headers = flag('--unsigned')
    ? {}
    : { 'x-hamdam-timestamp': String(ts), 'x-hamdam-signature': sig };
  return call('POST', '/packages', { body: raw, headers });
}

function review(code) {
  const versionId = args[0];
  if (!versionId) throw new Error(`usage: ${cmd} <versionId>`);
  const editor = Number((env.TELEGRAM_EDITOR_USER_IDS || '').split(',')[0]);
  return call('POST', '/telegram/webhook', {
    headers: { 'x-telegram-bot-api-secret-token': env.TELEGRAM_WEBHOOK_SECRET },
    body: {
      update_id: Date.now(),
      callback_query: {
        id: `cli-${Date.now()}`,
        from: { id: editor, username: 'cli_editor' },
        message: { message_id: 0, chat: { id: env.TELEGRAM_REVIEW_CHAT_ID } },
        data: `rv:${code}:${versionId}`,
      },
    },
  });
}

const commands = {
  send,
  approve: () => review('a'),
  reject: () => review('r'),
  hold: () => review('h'),
  package: () => call('GET', `/packages/${args[0]}`, { headers: admin }),
  connect: () =>
    call('POST', '/social-accounts', {
      headers: admin,
      body: { page: 'hamdam-af', ig_user_id: args[0], access_token: args[1] },
    }),
  accounts: () => call('GET', '/social-accounts', { headers: admin }),
  health: () => call('GET', '/health'),
};

if (!commands[cmd]) {
  console.log(readFileSync(new URL(import.meta.url), 'utf8').split('*/')[0]);
  process.exit(1);
}
commands[cmd]().then(
  (s) => process.exit(s && s >= 400 ? 1 : 0),
  (e) => (console.error(e.message), process.exit(1)),
);
