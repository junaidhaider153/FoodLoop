# syntax=docker/dockerfile:1.7
FROM node:24-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV COREPACK_HOME="/pnpm/corepack"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
WORKDIR /app

FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/contracts/package.json packages/contracts/tsconfig.json ./packages/contracts/
COPY apps/api/package.json ./apps/api/
COPY apps/worker/package.json apps/worker/tsconfig.json ./apps/worker/
COPY apps/web/package.json ./apps/web/
RUN pnpm install --frozen-lockfile --filter @foodloop/contracts... --filter @foodloop/worker...

COPY configs ./configs
COPY packages/contracts/src ./packages/contracts/src
COPY apps/worker/src ./apps/worker/src
RUN pnpm --filter @foodloop/contracts build && pnpm --filter @foodloop/worker build
RUN pnpm --filter @foodloop/worker --prod deploy --legacy /prod/worker

FROM node:24-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /prod/worker ./
COPY --from=build --chown=node:node /app/apps/worker/dist ./dist
COPY --from=build --chown=node:node /app/configs ./configs
USER node
CMD ["node", "dist/main.js"]
