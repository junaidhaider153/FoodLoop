# syntax=docker/dockerfile:1.7
# One-off migration image built with devDependencies (drizzle-kit) per docs/DEPLOYMENT.md §2.
FROM node:24-alpine
ENV PNPM_HOME="/pnpm"
ENV COREPACK_HOME="/pnpm/corepack"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml drizzle.config.ts ./
COPY packages/contracts/package.json ./packages/contracts/
COPY apps/api/package.json ./apps/api/
COPY apps/worker/package.json ./apps/worker/
COPY apps/web/package.json ./apps/web/
RUN pnpm install --frozen-lockfile --filter .

COPY database ./database
COPY scripts/init_db.mjs scripts/db-guard.mjs ./scripts/

USER node
CMD ["sh", "-c", "node scripts/init_db.mjs && ./node_modules/.bin/drizzle-kit migrate && node scripts/init_db.mjs"]
