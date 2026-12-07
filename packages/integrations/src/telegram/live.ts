import { scrubString } from '@hamdam/logger';
import type { InlineKeyboard, SendMessageOptions, TelegramClient, TelegramPhoto } from './types';

export class TelegramApiError extends Error {
  constructor(
    readonly status: number,
    readonly description: string,
    readonly retryAfter?: number,
  ) {
    super(`Telegram API ${status}: ${scrubString(description)}`);
    this.name = 'TelegramApiError';
  }
}

/** Bot API over HTTPS. Photos are uploaded as multipart (works with private storage). */
export class LiveTelegramClient implements TelegramClient {
  private readonly base: string;
  constructor(token: string) {
    this.base = `https://api.telegram.org/bot${token}`;
  }

  private async call<T>(method: string, body: FormData | Record<string, unknown>): Promise<T> {
    const isForm = body instanceof FormData;
    const res = await fetch(`${this.base}/${method}`, {
      method: 'POST',
      body: isForm ? body : JSON.stringify(body),
      headers: isForm ? undefined : { 'content-type': 'application/json' },
      signal: AbortSignal.timeout(60_000),
    });
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      result?: T;
      description?: string;
      parameters?: { retry_after?: number };
    };
    if (!res.ok || !json.ok)
      throw new TelegramApiError(
        res.status,
        json.description ?? 'unknown',
        json.parameters?.retry_after,
      );
    return json.result as T;
  }

  async sendMediaGroup(chatId: string, photos: TelegramPhoto[]): Promise<number[]> {
    if (photos.length === 1) {
      // sendMediaGroup needs 2–10 items
      const p = photos[0]!;
      const f = new FormData();
      f.set('chat_id', chatId);
      if (p.caption) f.set('caption', p.caption);
      f.set('photo', new Blob([new Uint8Array(p.data)], { type: 'image/png' }), 'p0.png');
      return [(await this.call<{ message_id: number }>('sendPhoto', f)).message_id];
    }
    const form = new FormData();
    form.set('chat_id', chatId);
    form.set(
      'media',
      JSON.stringify(
        photos.map((p, i) => ({
          type: 'photo',
          media: `attach://p${i}`,
          ...(p.caption ? { caption: p.caption } : {}),
        })),
      ),
    );
    photos.forEach((p, i) =>
      form.set(`p${i}`, new Blob([new Uint8Array(p.data)], { type: 'image/png' }), `p${i}.png`),
    );
    const r = await this.call<Array<{ message_id: number }>>('sendMediaGroup', form);
    return r.map((m) => m.message_id);
  }

  async sendMessage(chatId: string, text: string, opts: SendMessageOptions = {}): Promise<number> {
    const reply_markup = opts.keyboard
      ? { inline_keyboard: opts.keyboard }
      : opts.forceReply
        ? { force_reply: true, selective: true }
        : undefined;
    const r = await this.call<{ message_id: number }>('sendMessage', {
      chat_id: chatId,
      text,
      reply_markup,
      ...(opts.replyToMessageId ? { reply_parameters: { message_id: opts.replyToMessageId } } : {}),
    });
    return r.message_id;
  }

  async editMessage(
    chatId: string,
    messageId: number,
    text: string,
    keyboard?: InlineKeyboard,
  ): Promise<void> {
    await this.call('editMessageText', {
      chat_id: chatId,
      message_id: messageId,
      text,
      reply_markup: { inline_keyboard: keyboard ?? [] },
    });
  }

  async answerCallback(callbackQueryId: string, text: string): Promise<void> {
    await this.call('answerCallbackQuery', { callback_query_id: callbackQueryId, text });
  }
}
