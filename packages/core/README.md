# @hamdam/core

سرویس‌های دامنه که هم API و هم Workerها استفاده می‌کنند.

- `PackagesService.ingest(payload)` — ذخیره بسته به‌صورت نسخه تغییرناپذیر (پارت ۱.۲/۱.۴):
  - `external_id` تکراری + محتوای یکسان ← همان نسخه (`duplicate: true`)، بدون ردیف جدید؛ درخواست‌های هم‌زمان هم امن‌اند (تراکنش Serializable + قیدهای یکتا).
  - محتوای تغییرکرده ← نسخه N+1؛ نسخه‌های باز قبلی `superseded` می‌شوند ولی هرگز حذف یا بازنویسی نمی‌شوند.
  - ثبت تأیید سردبیری (`approvals.kind = editorial`) با `editor_id`، زمان تأیید و hash محتوا؛ ثبت در `audit_logs`.
- `ContentIntegrity` — دروازه حفظ متن (پارت ۱.۵): `load` hash payload ذخیره‌شده را با تأیید مقایسه می‌کند و `assert(stage, approved, produced)` هر اختلاف را با `CONTENT_MISMATCH` متوقف می‌کند.
- `JobRunner` (پارت ۲.۱) — اجرای حداکثر یک‌باره موفق هر `(version, step, format)`؛ `PermanentError` بدون تلاش مجدد.
- `transition` / `TRANSITIONS` — state machine نسخه با compare-and-set اتمیک.
- `ReviewService` (پارت ۳.۲) — پردازش دکمه‌ها و پاسخ‌های Telegram؛ کلیک دوباره «تأیید» Job تازه نمی‌سازد.
- `SocialAccountsService` (پارت ۳.۳) — اتصال حساب، بررسی دسترسی‌ها، توکن رمزنگاری‌شده که هرگز بیرون داده نمی‌شود.
