# @hamdam/db

Prisma schema، migrationها و client.

```bash
pnpm --filter @hamdam/db exec prisma migrate dev --name <name>   # migration جدید
pnpm --filter @hamdam/db exec prisma migrate deploy              # اعمال در محیط
```

جداول فاز ۱: `countries`، `pages`، `content_packages` (یکتا: `external_id` و `(page_id, slug)`)، `package_versions` (یکتا: `(package_id, version)` و `(package_id, content_hash)`)، `content_cards`، `news_sources`، `approvals`، `audit_logs`.

`seedPilot(prisma)` کشور و پیج پایلوت (`hamdam-af`) را به‌صورت idempotent می‌سازد (تصمیم باز ۳).
