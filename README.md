# همدم (Hamdam)

پلتفرم تبدیل بسته‌های خبری تأییدشده به پست‌های اینستاگرام — با پیش‌نمایش و تأیید سردبیر در Telegram.

سند فنی: [`docs/spec.md`](docs/spec.md) · تصمیم‌های معماری: [`docs/adr/`](docs/adr/) · دمو: [`docs/demo.md`](docs/demo.md) · گزارش تست MVP: [`docs/mvp-e2e.md`](docs/mvp-e2e.md)

## 🎬 دمو در یک دستور

> 👩‍💻 **برای تست توسط برنامه‌نویس:** همه‌چیز در [`TESTING.md`](TESTING.md) است (راه‌اندازی، چک‌لیست سناریوها، CLI، تست‌های خودکار، رفع اشکال).

```bash
cp .env.example .env && pnpm deps:up && pnpm setup && pnpm demo   # سپس http://localhost:3000/demo
```

ارسال بسته ← رندر کارت‌ها ← پیش‌نمایش و تأیید در Telegram ← انتشار در Instagram (Telegram و Meta شبیه‌سازی‌شده؛ بقیه کد واقعی است).

![demo](docs/demo/2-published-instagram.png)

## وضعیت

| فاز                                                                  | وضعیت                                                                     |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| ۰ — پایه (monorepo، Docker، config، لاگ، CI)                         | ✅                                                                        |
| ۱ — دریافت، اعتبارسنجی، نسخه‌بندی، حفظ متن                           | ✅                                                                        |
| ۲ — صف، رندر Playwright، استوری/مربع، RTL، قوانین اندازه، ذخیره‌سازی | ✅                                                                        |
| ۳ — Telegram، تأیید، Meta، انتشار idempotent، خطاها                  | ✅ با mock · ⏳ تست با حساب واقعی Meta و ربات واقعی (تصمیم‌های باز ۲ و ۳) |

## پیش‌نیازها

- Node.js 22 LTS، pnpm 10
- PostgreSQL 16 و Redis 7 (یا Docker Compose)

## دستورها

```bash
pnpm install
pnpm build    # build همه پکیج‌ها به ترتیب وابستگی
pnpm test     # Vitest
pnpm lint
```

## ساختار

| مسیر                    | نقش                                         |
| ----------------------- | ------------------------------------------- |
| `apps/api`              | NestJS Core Backend                         |
| `apps/workers`          | Workerهای BullMQ                            |
| `packages/contracts`    | Schemaها (Zod)، تایپ‌ها، hash، قوانین دامنه |
| `packages/config`       | پیکربندی env با اعتبارسنجی                  |
| `packages/logger`       | لاگ JSON با حذف اسرار                       |
| `packages/db`           | Prisma schema و migrationها                 |
| `packages/queue`        | تعریف صف‌ها و کلیدهای idempotency           |
| `packages/core`         | سرویس‌های دامنه مشترک بین api و workers     |
| `packages/integrations` | آداپترها: ذخیره‌سازی، Telegram، Meta        |
| `services/render`       | قالب‌های HTML/CSS و رندر Playwright         |
| `infra/`                | Docker و CI                                 |
| `assets/`               | فونت‌ها و قالب‌ها                           |

## زنجیره MVP

```
newsroom ──HMAC──▶ POST /packages ─▶ [content] ─▶ [render ×format] ─▶ [notify: preview] ─▶ Telegram
                    (validate, version,                                         │ ✅ approve (webhook)
                     approval hash)                                             ▼
                                         Instagram ◀── [publish] ◀── approved ◀─┘
```

وضعیت نسخه: `validated → rendering → rendered → pending_review → approved → publishing → published` (+ `held`، `rejected`، `failed`، `superseded`).

## اجرای محلی

```bash
cp .env.example .env          # مقادیر را تنظیم کنید
docker compose up --build     # postgres, redis, migrate, api, workers
curl localhost:3000/health    # {"status":"ok","checks":{"db":"up","redis":"up"}}
```

بدون Docker: PostgreSQL و Redis محلی، سپس `pnpm build && node apps/api/dist/main.js`.

## پیکربندی

همه تنظیمات از env خوانده و با Zod اعتبارسنجی می‌شوند (`packages/config`). متغیر ناقص یا نامعتبر = توقف با فهرست دقیق خطاها. توضیح هر متغیر در `.env.example`.

## لاگ و خطا

- لاگ‌ها JSON (pino) هستند؛ کلیدهای حساس (`token`، `secret`، `authorization`، ...) و `access_token=` در URLها حذف می‌شوند.
- هر درخواست `X-Request-Id` دارد (ورودی یا تولیدشده) و خطاهای unhandled با همان `requestId` لاگ می‌شوند.
- CI: `infra/ci/gitlab-ci.yml` (و نسخه آینه GitHub Actions).
