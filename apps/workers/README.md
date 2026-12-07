# @hamdam/workers

فرایند Workerها (BullMQ). `WORKER_QUEUES=render` فقط Worker رندر را اجرا می‌کند (برای انتقال به سرور جدا).

| صف        | Processor               | کار                                                                                           |
| --------- | ----------------------- | --------------------------------------------------------------------------------------------- |
| `content` | `processors/content.ts` | بررسی hash نسخه با تأیید سردبیری، انتقال به `rendering`، ساخت Job رندر برای هر فرمت           |
| `render`  | `processors/render.ts`  | رندر، بررسی متن (CONTENT_MISMATCH)، آپلود، ثبت asset؛ وقتی همه فرمت‌ها موفق شدند ← `rendered` |

تست‌های یکپارچه با `test/harness.ts` همین processorها را روی Postgres/Redis واقعی اجرا می‌کنند.
