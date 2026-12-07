# راهنمای تست دموی همدم برای برنامه‌نویس

همه آنچه برای اجرا، تست و بررسی MVP لازم است، در همین فایل آمده.

**MVP چیست؟** یک بسته خبری تأییدشده وارد سیستم می‌شود. سیستم آن را اعتبارسنجی و نسخه‌بندی می‌کند و با Playwright به کارت‌های PNG تبدیل می‌کند. پیش‌نمایش برای سردبیر به Telegram می‌رود و بعد از تأیید، پست در Instagram منتشر می‌شود.

در دمو، **فقط Telegram و Instagram شبیه‌سازی** شده‌اند. حالت آن‌ها در Redis نگه داشته می‌شود. API، Workerها، صف BullMQ، دیتابیس و رندر Chromium همه کد واقعی هستند.

---

## ۱. پیش‌نیازها

| ابزار              | نسخه                          |
| ------------------ | ----------------------------- |
| Node.js            | 22 LTS                        |
| pnpm               | 10 (`corepack enable`)        |
| PostgreSQL + Redis | 16 و 7. ساده‌ترین راه: Docker |

## ۲. راه‌اندازی (حدود ۳ دقیقه)

```bash
git clone <repo> hamdam && cd hamdam
git checkout claude/jolly-archimedes-h5gxb9
cp .env.example .env
pnpm deps:up        # PostgreSQL و Redis با Docker (دیتابیس hamdam_test هم ساخته می‌شود)
pnpm setup          # نصب پکیج‌ها + دانلود Chromium برای Playwright + build + migration (دیتابیس اصلی و تست)
```

- **بدون Docker:** PostgreSQL و Redis خودتان را اجرا کنید و `DATABASE_URL` و `REDIS_URL` را در `.env` تنظیم کنید. کاربر دیتابیس باید دسترسی `CREATEDB` داشته باشد. `pnpm db:migrate` دیتابیس `<نام>_test` را خودش می‌سازد.
- **اگر Chromium از قبل نصب است:** `pnpm setup:browser` را رد کنید و `PLAYWRIGHT_BROWSERS_PATH` را تنظیم کنید. نسخه Playwright ثابت روی `1.63.0` است.

## ۳. اجرای دمو

```bash
pnpm demo           # build + migrate + api + workers
```

سپس <http://localhost:3000/demo> را باز کنید. صفحه سه ستون دارد:

| سیستم سردبیری                                                                        | Telegram (چت بررسی)                                            | Instagram (پیج تست)             |
| ------------------------------------------------------------------------------------ | -------------------------------------------------------------- | ------------------------------- |
| ارسال بسته با امضای HMAC، دکمه‌های تست، شبیه‌سازی خطای Meta، و وضعیت Jobها و فایل‌ها | آلبوم تصاویر، کپشن کامل و دکمه‌های inline که واقعاً کار می‌کنند | پروفایل، grid و نمای پست/کاروسل |

اگر فقط سرور را بدون build دوباره می‌خواهید: `pnpm demo:start`. برای پاک کردن همه داده‌های دمو، دکمه «↺ شروع دوباره دمو» را بزنید.

## ۴. چک‌لیست تست دستی

هر ردیف را انجام دهید و نتیجه را با ستون «انتظار» مقایسه کنید.

| ✔   | اقدام                                          | انتظار                                                                                                                                                                                                                                                       |
| --- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| ☐   | «ارسال خبر کوتاه»                              | پاسخ `201` با `version: 1` و `status: validated`. چند ثانیه بعد، در Telegram یک آلبوم ۳ کارت مربع با کپشن کامل دری و فرانسوی، یک آلبوم ۳ استوری و یک کارت بررسی با ۴ دکمه ظاهر می‌شود. در خط تولید، وضعیت به «در انتظار بررسی» می‌رسد و ۶ تصویر ساخته می‌شود |
| ☐   | کلیک روی تصویرها                               | ابعاد درست است: مربع ۱۰۸۰×۱۰۸۰ و استوری ۱۰۸۰×۱۹۲۰. حروف دری متصل و راست‌چین‌اند و فرانسوی چپ‌چین است                                                                                                                                                         |
| ☐   | «✅ تأیید انتشار»                              | یک کاروسل ۳ تصویری در Instagram منتشر می‌شود. پیام «📣 منتشر شد» با لینک می‌آید و کارت بررسی بدون دکمه می‌شود                                                                                                                                                |
| ☐   | مقایسه کپشن پست با کپشن تلگرام                 | کاملاً یکسان، کاراکتر به کاراکتر                                                                                                                                                                                                                              |
| ☐   | «ارسال دوباره همان بسته»                       | پاسخ `200` با `duplicate: true` و همان `version_id`. بسته یا نسخه جدیدی ساخته نمی‌شود                                                                                                                                                                        |
| ☐   | «ارسال نسخه ویرایش‌شده» (روی یک خبر تأییدنشده) | نسخه ۲ با hash جدید ساخته می‌شود. نسخه قبلی `superseded` می‌شود ولی محتوایش دست نمی‌خورد                                                                                                                                                                     |
| ☐   | «ارسال بسته نامعتبر»                           | پاسخ `422 VALIDATION_FAILED` با فهرست خطاها، مثلاً `content.fr.title REQUIRED` و `cards.0.fa MAX_LENGTH limit 280 actual 300`                                                                                                                                 |
| ☐   | «ارسال بدون امضا»                              | پاسخ `401 INVALID_SIGNATURE`                                                                                                                                                                                                                                 |
| ☐   | «ارسال خبر تکی»                                | دو تصویر ساخته می‌شود: کاور ۱۰۸۰×۱۳۵۰ با حاشیه حداقل ۴۸px و استوری ۱۰۸۰×۱۹۲۰. بعد از تأیید، یک پست تک‌تصویری منتشر می‌شود                                                                                                                                    |
| ☐   | «⏸ نگه‌داشتن»، بعد «❌ رد»                     | وضعیت به `held` و بعد `rejected` می‌رود و دیگر قابل تأیید نیست                                                                                                                                                                                               |
| ☐   | «💬 ثبت نظر»                                   | ربات می‌پرسد. کادر پاسخ پایین چت باز می‌شود و نظر در جدول `review_actions` ثبت می‌شود                                                                                                                                                                        |
| ☐   | «خطای ۵۰۰»، بعد تأیید یک خبر                   | در جزئیات `publish:transient_error` ثبت می‌شود. BullMQ تقریباً ۳۰ ثانیه بعد دوباره تلاش می‌کند و پست منتشر می‌شود                                                                                                                                             |
| ☐   | «کرش بعد از publish»، بعد تأیید                | Meta پست را می‌سازد ولی Worker پاسخ را از دست می‌دهد. تلاش بعدی `reconcile` می‌کند. **فقط یک پست** ساخته می‌شود                                                                                                                                              |
| ☐   | «توکن منقضی»، بعد تأیید                        | پیام ⛔ `TOKEN_INVALID` در Telegram می‌آید، نسخه `failed` و حساب `token_invalid` می‌شود. «اتصال دوباره حساب» آن را درست می‌کند                                                                                                                               |

## ۵. تست بدون صفحه دمو (CLI و curl)

دمو یا API باید در حال اجرا باشد. CLI مقادیر را از `.env` می‌خواند.

```bash
pnpm cli health
pnpm cli send assets/samples/package-short.json --fresh     # بسته جدید با امضای HMAC
pnpm cli send assets/samples/package-short.json             # ارسال دوباره ← 200 duplicate (اگر قبلاً همین فایل را فرستاده باشید)
pnpm cli send assets/samples/package-single.json --unsigned # ← 401
pnpm cli approve <version_id>       # همان webhook تلگرام؛ اجرای دوم ← accepted: false
pnpm cli reject <version_id>
pnpm cli package <package_id>       # وضعیت نسخه‌ها (API مدیریتی)
pnpm cli accounts                   # حساب‌های متصل (هرگز توکن برنمی‌گرداند)
pnpm cli connect 17841400000000001 mock-any-token   # توکن mock باید با mock- شروع شود
```

اگر حساب Instagram وصل نیست، یک بار صفحه `/demo` را باز کنید، یا `pnpm cli connect ...` را اجرا کنید. بدون حساب متصل، انتشار با خطای `NO_ACCOUNT` متوقف می‌شود.

**امضای دستی با curl** (برای سیستم سردبیری):

```bash
BODY=$(cat assets/samples/package-single.json)
TS=$(date +%s)
SIG="sha256=$(printf '%s.%s' "$TS" "$BODY" | openssl dgst -sha256 -hmac "$INGEST_HMAC_SECRET" -hex | sed 's/.* //')"
curl -i localhost:3000/packages -H 'content-type: application/json' \
  -H "x-hamdam-timestamp: $TS" -H "x-hamdam-signature: $SIG" --data "$BODY"
```

قرارداد امضا: `X-Hamdam-Signature = "sha256=" + hex(HMAC_SHA256(secret, "<timestamp>.<rawBody>"))`. اختلاف timestamp با ساعت سرور نباید بیشتر از ۳۰۰ ثانیه باشد.

## ۶. تست‌های خودکار

```bash
pnpm test           # ۹۸ تست (به PostgreSQL، Redis و Chromium واقعی نیاز دارد)
pnpm lint && pnpm format:check
```

- تست‌ها به‌طور پیش‌فرض به `postgresql://hamdam:hamdam@localhost:5432/hamdam_test` و Redis db 15 وصل می‌شوند. برای تغییر: `DATABASE_URL=... REDIS_URL=... pnpm test`.
- ⚠️ تست‌ها دیتابیس تست را **truncate** می‌کنند و فقط روی دیتابیسی که نامش `_test` دارد اجرا می‌شوند.

| فایل                                        | پوشش                                                                                                        |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `packages/contracts/src/*.test.ts`          | اعتبارسنجی، hash، تشخیص تغییر متن، امضای HMAC                                                               |
| `apps/api/test/packages.test.ts`            | `POST /packages`: کدهای 401/422/409، idempotency (حتی هم‌زمان)، نسخه‌بندی                                   |
| `services/render/test/render.test.ts`       | ابعاد، ثبات hash، RTL و اتصال حروف، فونت ثابت کاور، حاشیه ۴۸px، کوچک‌سازی متن، مقایسه پیکسلی با تصاویر مرجع |
| `apps/workers/test/render-pipeline.test.ts` | صف و Jobها، اجرای دوباره بدون کار اضافی، تلاش مجدد فقط برای مرحله ناموفق، `CONTENT_MISMATCH`                |
| `apps/api/test/e2e-mvp.test.ts`             | سناریوی کامل MVP، دوبار کلیک تأیید، کرش بعد از publish، خطای ۵۰۰، توکن منقضی، نشت نکردن توکن                |

اگر قالب کارت‌ها را عمداً تغییر دادید، تصاویر مرجع را به‌روز کنید: `UPDATE_REFS=1 pnpm test services/render`.

## ۷. کجا را نگاه کنیم

| چه چیزی             | کجا                                                                          |
| ------------------- | ---------------------------------------------------------------------------- |
| نسخه‌ها و وضعیتشان  | `package_versions` (‏`status`، `content_hash`، `payload`)                    |
| تأییدها             | `approvals` (‏`editorial` از سیستم سردبیری، `publish` از Telegram)           |
| Jobها و idempotency | `jobs` (‏`idempotency_key = <version>.<step>.<format>`)                      |
| فایل‌ها             | جدول `assets` (فقط کلید، ابعاد و hash). خود فایل‌ها در `var/storage/`        |
| انتشار              | `publications` (‏`creation_id`، `post_id`، `permalink`) و `publish_attempts` |
| بررسی سردبیر        | `review_actions` و `telegram_messages`                                       |
| تاریخچه             | `audit_logs`                                                                 |
| لاگ‌ها              | خروجی `pnpm demo`: JSON با `requestId`، پیشوند `[api]` و `[workers]`         |

```bash
psql postgresql://hamdam:hamdam@localhost:5432/hamdam -c "select version, status, left(content_hash,10) from package_versions order by created_at desc limit 5;"
```

## ۸. نقشه کد

```
apps/api/src/packages/          POST /packages (HmacGuard ← validatePackage ← PackagesService ← صف content)
apps/api/src/telegram/          webhook ← ReviewService
apps/api/src/demo/ + public/    صفحه دمو (فقط با DEMO_MODE)
apps/workers/src/processors/    content ← render ← notify(preview) ← publish ← notify(published|failed)
packages/contracts/             schema بسته، محدودیت‌ها، hash، ContentGuard، کپشن، HMAC
packages/core/                  نسخه‌بندی، ContentIntegrity، JobRunner، state machine، Review، SocialAccounts
packages/integrations/          Storage (local/S3)، Telegram (live/mock)، Meta (live/mock)، TokenCipher
services/render/                قالب‌های HTML/CSS + Playwright + قوانین چیدمان
```

تصمیم‌های معماری در `docs/adr/` و سند فنی کامل در `docs/spec.md` است. گزارش تست MVP: `docs/mvp-e2e.md`.

## ۹. اتصال به سرویس‌های واقعی (اختیاری)

در `.env`:

```
TELEGRAM_DRIVER=live
TELEGRAM_BOT_TOKEN=...            # از BotFather
TELEGRAM_REVIEW_CHAT_ID=...       # شناسه گروه بررسی
TELEGRAM_EDITOR_USER_IDS=...      # شناسه عددی سردبیرها
META_DRIVER=live
STORAGE_DRIVER=s3                 # Meta باید image_url را از اینترنت دانلود کند
S3_ENDPOINT=... S3_BUCKET=... S3_ACCESS_KEY_ID=... S3_SECRET_ACCESS_KEY=...
DEMO_MODE=false
```

بعد webhook را ثبت کنید و حساب Instagram را وصل کنید:

```bash
curl "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" \
  -d url="$PUBLIC_BASE_URL/telegram/webhook" -d secret_token="$TELEGRAM_WEBHOOK_SECRET"
pnpm cli connect <ig_user_id> <long-lived-access-token>
```

## ۱۰. محدودیت‌های شناخته‌شده

- انتشار روی حساب واقعی Instagram هنوز تست نشده (پارت‌های ۳.۳، ۳.۴ و ۳.۶ منتظر اپ Meta هستند). جزئیات در `docs/adr/003-meta-publish-idempotency.md`.
- Meta رسماً تصویر JPEG می‌خواهد و خروجی فعلی PNG است. این باید با حساب واقعی بررسی شود.
- فونت IRANSansX تجاری است و در ریپو نیست. فعلاً Vazirmatn جایگزین است. اگر فایل‌های `IRANSansX-{Regular,Medium,Bold,ExtraBold}.woff2` در `assets/fonts` قرار بگیرند، خودکار استفاده می‌شوند.
- Docker image برنامه (`docker compose up --build`) در محیط توسعه ما build نشد، چون آن محیط به npm دسترسی نداشت. برای تست، فقط `pnpm deps:up` (PostgreSQL و Redis) کافی است.
- تأخیر تلاش مجدد انتشار ۳۰ ثانیه است، پس سناریوهای خطا در دمو نیم دقیقه طول می‌کشند.

## ۱۱. رفع اشکال

| مشکل                                                            | راه‌حل                                                                                           |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `Invalid configuration: ... missing`                            | متغیر گفته‌شده را در `.env` تنظیم کنید (راهنما در `.env.example` است)                            |
| `Executable doesn't exist ... chromium`                         | `pnpm setup:browser` را اجرا کنید یا `PLAYWRIGHT_BROWSERS_PATH` را تنظیم کنید                    |
| در `/health` مقدار `db: down` یا `redis: down` است              | `pnpm deps:up` یا `docker compose ps`                                                            |
| تصویر خبر تکی رندر نمی‌شود                                      | API باید روی همان `PORT` بالا باشد، چون تصویر نمونه از `/demo/samples/photo-1.jpg` دانلود می‌شود |
| انتشار با `NO_ACCOUNT` متوقف می‌شود                             | صفحه `/demo` را یک بار باز کنید یا `pnpm cli connect ...`                                        |
| پورت ۳۰۰۰ اشغال است                                             | `PORT` و `PUBLIC_BASE_URL` را در `.env` عوض کنید                                                 |
| تست‌ها با `refusing to reset a non-test database` متوقف می‌شوند | نام دیتابیس در `DATABASE_URL` باید شامل `_test` باشد                                             |
