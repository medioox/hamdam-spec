# ADR-002: انتخاب ORM و مدیر پکیج

**وضعیت:** پذیرفته (پیش‌فرض سند؛ تصمیم باز شماره ۱ در بخش ۹) — 2026-12-07

## تصمیم

- **مدیر پکیج:** pnpm workspaces (نصب سریع، lockfile واحد، اجرای topological با `pnpm -r`).
- **ORM:** Prisma 6.
  - schema اعلانی و migrationهای SQL قابل بازبینی در `packages/db/prisma/migrations`.
  - تایپ‌های تولیدشده با `strict` سازگارند.
  - قیدهای یکتایی (مثلاً `(page_id, slug)` و `idempotency_key`) در schema تعریف می‌شوند.
- **تست:** Vitest (یک پیکربندی در ریشه، با `unplugin-swc` برای decorator metadata در NestJS).
- **TypeScript:** 5.9 با `strict: true` و `noUncheckedIndexedAccess`.

## گزینه‌های ردشده

- TypeORM: migrationهای خودکار کمتر قابل پیش‌بینی، تایپ‌های ضعیف‌تر برای کوئری‌ها.

## پیامدها

- انتقال وضعیت‌ها (state machine) با `updateMany` شرطی انجام می‌شود تا اتمیک باشد.
- اگر تیم TypeORM را انتخاب کند، فقط `packages/db` و `packages/core` تغییر می‌کنند.
