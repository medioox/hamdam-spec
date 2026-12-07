import type { AppConfig } from '@hamdam/config';
import type { Redis } from 'ioredis';
import { LiveMetaClient, MetaClient, MockMetaClient } from './meta';
import { LiveTelegramClient, MockTelegramClient, TelegramClient } from './telegram';

export function createTelegram(c: AppConfig, redis: Redis): TelegramClient {
  return c.TELEGRAM_DRIVER === 'live'
    ? new LiveTelegramClient(c.TELEGRAM_BOT_TOKEN!)
    : new MockTelegramClient(redis);
}

export function createMeta(c: AppConfig, redis: Redis): MetaClient {
  return c.META_DRIVER === 'live'
    ? new LiveMetaClient(c.META_GRAPH_VERSION)
    : new MockMetaClient(redis, c.PUBLIC_BASE_URL);
}
