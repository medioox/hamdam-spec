# @hamdam/integrations

آداپترهای سرویس‌های خارجی، هرکدام پشت یک interface با پیاده‌سازی mock/محلی.

- **Storage (پارت ۲.۶):** `ObjectStorage` با `LocalStorage` (دیسک + لینک امضاشده HMAC از `GET /files/...`) و `S3Storage` (Cloudflare R2 یا Amazon S3). دیتابیس فقط کلید، نوع، ابعاد، حجم و hash را نگه می‌دارد.
- `fetchImageAsDataUrl` — دانلود تصویر سردبیر (فقط http(s)، jpeg/png/webp، حداکثر ۱۵MB).
