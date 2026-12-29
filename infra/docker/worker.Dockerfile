# syntax=docker/dockerfile:1.7
FROM node:24-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable
WORKDIR /app

FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/contracts/package.json packages/contracts/tsconfig.json ./packages/contracts/
COPY apps/worker/package.json apps/worker/tsconfig.json ./apps/worker/
RUN pnpm install --frozen-lockfile --filter @foodloop/contracts... --filter @foodloop/worker...

COPY packages/contracts/src ./packages/contracts/src
COPY apps/worker/src ./apps/worker/src
RUN pnpm --filter @foodloop/contracts build && pnpm --filter @foodloop/worker build
RUN pnpm --filter @foodloop/worker --prod deploy /prod/worker

FROM node:24-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /prod/worker ./
COPY --from=build --chown=node:node /app/apps/worker/dist ./dist
USER node
CMD ["node", "dist/main.js"]
