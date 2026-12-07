export interface InlineButton {
  text: string;
  callback_data: string;
}
export type InlineKeyboard = InlineButton[][];

export interface TelegramPhoto {
  /** Storage key (mock keeps it, live client uploads `data`). */
  key: string;
  data: Buffer;
  caption?: string;
}

export interface SendMessageOptions {
  keyboard?: InlineKeyboard;
  forceReply?: boolean;
  replyToMessageId?: number;
}

/** Subset of the Bot API used by Hamdam. */
export interface TelegramClient {
  sendMediaGroup(chatId: string, photos: TelegramPhoto[]): Promise<number[]>;
  sendMessage(chatId: string, text: string, opts?: SendMessageOptions): Promise<number>;
  editMessage(
    chatId: string,
    messageId: number,
    text: string,
    keyboard?: InlineKeyboard,
  ): Promise<void>;
  answerCallback(callbackQueryId: string, text: string): Promise<void>;
}

/** Minimal shape of incoming Bot API updates we handle. */
export interface TelegramUpdate {
  update_id?: number;
  callback_query?: {
    id: string;
    from: { id: number; username?: string; first_name?: string };
    message?: { message_id: number; chat: { id: number | string } };
    data?: string;
  };
  message?: {
    message_id: number;
    from?: { id: number; username?: string; first_name?: string };
    chat: { id: number | string };
    text?: string;
    reply_to_message?: { message_id: number };
  };
}
