# @hamdam/integrations

آداپترهای سرویس‌های خارجی، هرکدام پشت یک interface با پیاده‌سازی mock/محلی.

- **Storage (پارت ۲.۶):** `ObjectStorage` با `LocalStorage` (دیسک + لینک امضاشده HMAC از `GET /files/...`) و `S3Storage` (Cloudflare R2 یا Amazon S3). دیتابیس فقط کلید، نوع، ابعاد، حجم و hash را نگه می‌دارد.
- `fetchImageAsDataUrl` — دانلود تصویر سردبیر (فقط http(s)، jpeg/png/webp، حداکثر ۱۵MB).
- **Telegram (پارت ۳.۱–۳.۲):** `LiveTelegramClient` (Bot API، آپلود multipart) و `MockTelegramClient` (Redis، برای دمو و تست).
- **Meta (پارت ۳.۳–۳.۵):** `LiveMetaClient` (Graph API، توکن در هدر Authorization)، `MockMetaClient` (Redis، با تزریق خطا: `http500`، `token_expired`، `crash_after_publish`، `rate_limit`) و `classifyMetaError` (دائمی/موقت).
- `TokenCipher` — رمزنگاری AES-256-GCM توکن‌ها در حالت استراحت.
