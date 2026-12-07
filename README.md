# همدم (Hamdam)

پلتفرم تبدیل بسته‌های خبری تأییدشده به پست‌های اینستاگرام — با پیش‌نمایش و تأیید سردبیر در Telegram.

سند فنی: [`docs/spec.md`](docs/spec.md) · تصمیم‌های معماری: [`docs/adr/`](docs/adr/)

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
| مسیر | نقش |
|---|---|
| `apps/api` | NestJS Core Backend |
| `apps/workers` | Workerهای BullMQ |
| `packages/contracts` | Schemaها (Zod)، تایپ‌ها، hash، قوانین دامنه |
| `packages/config` | پیکربندی env با اعتبارسنجی |
| `packages/logger` | لاگ JSON با حذف اسرار |
| `packages/db` | Prisma schema و migrationها |
| `packages/queue` | تعریف صف‌ها و کلیدهای idempotency |
| `packages/core` | سرویس‌های دامنه مشترک بین api و workers |
| `packages/integrations` | آداپترها: ذخیره‌سازی، Telegram، Meta |
| `services/render` | قالب‌های HTML/CSS و رندر Playwright |
| `infra/` | Docker و CI |
| `assets/` | فونت‌ها و قالب‌ها |
