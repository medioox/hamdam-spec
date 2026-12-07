# @hamdam/contracts

قراردادهای مشترک، بدون وابستگی به دیتابیس.

- `packagePayloadSchema` — ساختار بسته ورودی سردبیری (Zod، `strict`، **بدون هیچ transform روی متن**).
- `validatePackage(input, { captionMaxChars })` — اعتبارسنجی کامل بودن و محدودیت‌ها؛ فقط گزارش (`field`, `code`, `limit`, `actual`) و هرگز اصلاح متن. طول‌ها بر حسب code point شمرده می‌شوند (ZWNJ یک کاراکتر است).
- `contentHashOf` / `approvedTextOf` / `canonicalJson` — hash قطعی محتوای تأییدشده (پارت ۱.۴).
- `assertTextIntegrity` و `ContentMismatchError` (`CONTENT_MISMATCH`) — مقایسه کاراکتر به کاراکتر متن خروجی با متن تأییدشده (پارت ۱.۵).
- `signBody` / `verifySignedBody` — امضای HMAC بسته‌ها: `X-Hamdam-Signature: sha256=HMAC(secret, "<ts>.<rawBody>")` و `X-Hamdam-Timestamp` (ثانیه یونیکس، پنجره پیش‌فرض ۳۰۰ ثانیه).
- `LIMITS` — محدودیت‌های محتوایی (عنوان، کارت، کپشن، متن فیسبوک ...).

نمونه بسته‌ها: `assets/samples/package-single.json` و `package-short.json`.
