import type { Redis } from 'ioredis';
import type { InlineKeyboard, SendMessageOptions, TelegramClient, TelegramPhoto } from './types';

export interface MockChatMessage {
  message_id: number;
  kind: 'photo' | 'text';
  date: string;
  text?: string;
  /** storage keys of photos */
  photo?: string;
  media_group_id?: string;
  keyboard?: InlineKeyboard;
  force_reply?: boolean;
  reply_to?: number;
  from: 'bot' | 'user';
  user?: string;
}

/**
 * Development/demo Telegram: messages are stored in Redis so the API demo page can render a
 * chat and send button presses back through the real webhook handler.
 */
export class MockTelegramClient implements TelegramClient {
  constructor(private readonly redis: Redis) {}

  private listKey = (chatId: string) => `mock:telegram:chat:${chatId}`;
  private async nextId() {
    return this.redis.incr('mock:telegram:seq');
  }
  private async push(chatId: string, m: MockChatMessage) {
    await this.redis.rpush(this.listKey(chatId), JSON.stringify(m));
  }

  async sendMediaGroup(chatId: string, photos: TelegramPhoto[]): Promise<number[]> {
    const group = `g${await this.nextId()}`;
    const ids: number[] = [];
    for (const p of photos) {
      const id = await this.nextId();
      ids.push(id);
      await this.push(chatId, {
        message_id: id,
        kind: 'photo',
        photo: p.key,
        text: p.caption,
        media_group_id: group,
        date: new Date().toISOString(),
        from: 'bot',
      });
    }
    return ids;
  }

  async sendMessage(chatId: string, text: string, opts: SendMessageOptions = {}): Promise<number> {
    const id = await this.nextId();
    await this.push(chatId, {
      message_id: id,
      kind: 'text',
      text,
      keyboard: opts.keyboard,
      force_reply: opts.forceReply,
      reply_to: opts.replyToMessageId,
      date: new Date().toISOString(),
      from: 'bot',
    });
    return id;
  }

  async editMessage(
    chatId: string,
    messageId: number,
    text: string,
    keyboard?: InlineKeyboard,
  ): Promise<void> {
    const all = await this.messages(chatId);
    const idx = all.findIndex((m) => m.message_id === messageId);
    if (idx < 0) throw new Error(`message ${messageId} not found`);
    const m = { ...all[idx]!, text, keyboard: keyboard ?? [] };
    await this.redis.lset(this.listKey(chatId), idx, JSON.stringify(m));
  }

  async answerCallback(callbackQueryId: string, text: string): Promise<void> {
    await this.redis.set(`mock:telegram:answer:${callbackQueryId}`, text, 'EX', 600);
    await this.redis.set('mock:telegram:last-answer', text, 'EX', 600);
  }

  /** Demo helper: record a message typed by the editor. */
  async recordUserMessage(
    chatId: string,
    text: string,
    user: string,
    replyTo?: number,
  ): Promise<number> {
    const id = await this.nextId();
    await this.push(chatId, {
      message_id: id,
      kind: 'text',
      text,
      reply_to: replyTo,
      from: 'user',
      user,
      date: new Date().toISOString(),
    });
    return id;
  }

  async messages(chatId: string): Promise<MockChatMessage[]> {
    return (await this.redis.lrange(this.listKey(chatId), 0, -1)).map(
      (s) => JSON.parse(s) as MockChatMessage,
    );
  }
}
