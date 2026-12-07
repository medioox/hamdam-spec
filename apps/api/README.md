# @hamdam/api

NestJS Core Backend. فقط ثبت می‌کند و پاسخ می‌دهد؛ کار سنگین در Workerها است.

| Endpoint            | احراز         | توضیح                                                                                                   |
| ------------------- | ------------- | ------------------------------------------------------------------------------------------------------- |
| `GET /health`       | —             | وضعیت Postgres و Redis (`200` یا `503`)                                                                 |
| `POST /packages`    | HMAC          | دریافت بسته: `201` نسخه جدید، `200` تکراری، `401` امضای نامعتبر، `422` خطاهای اعتبارسنجی با `details[]` |
| `GET /packages/:id` | `X-Admin-Key` | وضعیت بسته و نسخه‌ها                                                                                    |

همه پاسخ‌های خطا: `{ "error": { "code", "message", "requestId", "details?" } }`.

اجرا: `pnpm build && node apps/api/dist/main.js` (env طبق `.env.example`).
