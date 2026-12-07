# syntax=docker/dockerfile:1
# One build, two runtime targets: `api` (slim) and `workers` (Chromium for Playwright, FFmpeg later).
FROM node:22-bookworm-slim AS build
WORKDIR /app
RUN corepack enable
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps ./apps
COPY packages ./packages
COPY services ./services
RUN pnpm install --frozen-lockfile
RUN pnpm build && pnpm deploy --filter @hamdam/api --prod --legacy /out/api \
 && pnpm deploy --filter @hamdam/workers --prod --legacy /out/workers

FROM node:22-bookworm-slim AS api
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=build /out/api ./
COPY packages/db/prisma ./prisma
COPY assets ./assets
ENV NODE_ENV=production
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]

# Playwright image ships Chromium + system fonts deps; version must match package.json.
FROM mcr.microsoft.com/playwright:v1.63.0-noble AS workers
WORKDIR /app
COPY --from=build /out/workers ./
COPY assets ./assets
ENV NODE_ENV=production PLAYWRIGHT_BROWSERS_PATH=/ms-playwright HAMDAM_ASSETS_DIR=/app/assets
USER pwuser
CMD ["node", "dist/main.js"]
