# @hamdam/queue

صف‌های BullMQ: `content`، `render`، `notify`، `publish` (هرکدام یک Worker).

- `jobKey(versionId, step, format)` — کلید idempotency یکتا برای `(package_version, step, format)`؛ هم jobId در BullMQ و هم کلید یکتای جدول `jobs`.
- `RETRY` — سیاست تلاش مجدد نمایی هر مرحله. خطاهای دائمی (`PermanentError`، `CONTENT_MISMATCH`) بدون تلاش مجدد `dead` می‌شوند.
- اجرای کار با `JobRunner` در `@hamdam/core`: Job موفق دوباره اجرا نمی‌شود؛ فقط مرحله ناموفق دوباره اجرا می‌شود و خروجی مراحل موفق حفظ می‌شود.
