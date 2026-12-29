# syntax=docker/dockerfile:1.7
# One-off migration image built with devDependencies (drizzle-kit) per docs/DEPLOYMENT.md §2.
FROM node:24-alpine
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml drizzle.config.ts ./
COPY packages/contracts/package.json ./packages/contracts/
RUN pnpm install --frozen-lockfile --filter .

COPY database ./database
COPY scripts/init_db.mjs scripts/db-guard.mjs ./scripts/

USER node
CMD ["sh", "-c", "node scripts/init_db.mjs && pnpm exec drizzle-kit migrate && node scripts/init_db.mjs"]
