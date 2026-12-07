# ADR-006: Docker Compose در نسخه اولیه؛ Kubernetes فقط با نیاز واقعی

**وضعیت:** پذیرفته — 2026-12-07

## تصمیم

- محیط محلی و استقرار اولیه با `docker-compose.yml` ریشه: `postgres`، `redis`، `migrate` (یک‌باره)، `api`، `workers`.
- یک Dockerfile چندمرحله‌ای (`infra/docker/Dockerfile`) با دو target: `api` (node slim) و `workers` (image رسمی Playwright 1.63 که Chromium دارد).
- CI مرجع GitLab است (`infra/ci/gitlab-ci.yml`، از `.gitlab-ci.yml` include می‌شود). چون ریپوی فعلی روی GitHub است، `.github/workflows/ci.yml` همان مراحل را اجرا می‌کند تا هر commit واقعاً در CI اجرا شود.

## پیامدها

- Workerها با `WORKER_QUEUES` قابل تفکیک روی سرورهای جدا هستند بدون تغییر کد (پارت ۹.۵).
- نسخه Playwright در `package.json` و tag image باید هم‌زمان ارتقا یابند.
