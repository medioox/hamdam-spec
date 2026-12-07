# ADR-003: idempotency انتشار Meta با ذخیره `creation_id`

**وضعیت:** پذیرفته — 2026-12-07

## زمینه

Instagram Content Publishing دو مرحله دارد: ساخت container (`POST /{ig-user-id}/media`) و انتشار (`POST /{ig-user-id}/media_publish`). اگر Worker بعد از publish و قبل از ذخیره `post_id` کرش کند، اجرای دوباره نباید پست دوم بسازد.

## تصمیم (`apps/workers/src/processors/publish.ts`)

1. جدول `publications` یکتا روی `(version_id, social_account_id)`.
2. شناسه هر container فرزند (کاروسل) و container اصلی (`creation_id`) **بلافاصله** بعد از دریافت ذخیره می‌شود.
3. قبل از فراخوانی `media_publish`، وضعیت `publish_requested` و `publish_requested_at` ذخیره می‌شود.
4. بعد از دریافت پاسخ، `post_id` بلافاصله ذخیره و سپس `permalink` گرفته می‌شود.
5. **Reconcile:** اگر اجرای بعدی `publish_requested` بدون `post_id` ببیند، ابتدا `GET /{creation_id}?fields=status_code` را می‌پرسد:
   - `PUBLISHED` ← پست را در `GET /{ig-user-id}/media` با کپشن یکسان و زمان ≥ `publish_requested_at − 5min` پیدا و ثبت می‌کند؛ اگر هنوز فهرست نشده، خطای موقت (تلاش بعدی) — **هرگز** publish دوباره نمی‌شود.
   - `FINISHED` ← publish انجام نشده؛ فراخوانی دوباره امن است.
   - `ERROR`/`EXPIRED` ← container از نو ساخته می‌شود.
6. Job انتشار با کلید `<version>.publish.instagram` یک‌بار در صف است؛ کلیک دوباره «تأیید» با انتقال وضعیت اتمیک Job جدید نمی‌سازد.
7. قبل از ساخت container، کپشن با متن تأییدشده مقایسه می‌شود (`CONTENT_MISMATCH`) و تأیید انتشار باید hash فعلی محتوا را داشته باشد.

## طبقه‌بندی خطا (پارت ۳.۵)

| نوع   | نمونه                                                        | رفتار                                                                               |
| ----- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| دائمی | کد 190 (توکن)، 10 و 200–299 (دسترسی)، 100، خطاهای فرمت رسانه | Job `dead`، نسخه `failed`، حساب `token_invalid` (برای 190)، پیام Telegram به سردبیر |
| موقت  | HTTP 5xx، کدهای 1/2، 4/17/32/613 (محدودیت نرخ)، خطای شبکه    | تلاش مجدد نمایی (۶ بار، پایه ۳۰ ثانیه)؛ بعد از آخرین تلاش مثل دائمی                 |

هر فراخوانی در `publish_attempts` ثبت می‌شود (مرحله، نتیجه، HTTP، کد/زیرکد، پیام و پاسخ پاک‌سازی‌شده؛ بدون توکن). توکن در هدر `Authorization` ارسال می‌شود، نه در URL.

## مواردی که باید هنگام اتصال واقعی از مستندات رسمی Meta تأیید شود (تصمیم باز ۲)

- نسخه Graph API (`META_GRAPH_VERSION`، پیش‌فرض `v21.0`) و میزبان (`graph.facebook.com` برای Facebook Login، `graph.instagram.com` برای Instagram Login).
- سقف انتشار ۲۴ ساعته (`content_publishing_limit`) — در فاز ۷.۳ پیش از هر انتشار بررسی شود.
- فرمت تصویر: فقط JPEG رسماً پشتیبانی می‌شود؛ خروجی فعلی PNG است. اگر Meta PNG را رد کرد، تبدیل PNG→JPEG فقط برای فایل ارسالی به Meta اضافه شود (بدون تغییر متن).
- نسبت ابعاد مجاز (۴:۵ تا ۱.۹۱:۱) — کاور ۱۰۸۰×۱۳۵۰ و مربع ۱۰۸۰×۱۰۸۰ داخل این بازه‌اند.
- `image_url` باید از اینترنت قابل دسترس باشد ← در محیط واقعی `STORAGE_DRIVER=s3` (R2/S3 با لینک امضاشده).
