# MVP Fast Track — Start Building FoodLoop Today

**Document Version:** 1.4 | **Date:** 2026-12-29

## 1. Day-0 Commands

Prerequisites: Git, Node.js 24 LTS, Docker (Desktop or Engine), Google Antigravity.

```bash
corepack enable
cp .env.example .env          # PowerShell: Copy-Item .env.example .env
node scripts/check_consistency.mjs
docker compose up -d postgres s3 mailpit
pnpm install
pnpm db:setup
pnpm run gate
git init -b main
git add .
git commit -m "chore: foodloop v1.4 scaffold [T0.0]"
```

Fill the secrets in `.env` with random values (command at the top of the file).
Open `foodloop/` in Antigravity, run `/bootstrap`, then `/phase-0-concurrency-poc`.

## 2. The Pilot MVP in one sentence
A verified donor lists food on a phone, verified NGOs see it in a list and reserve portions without over-allocation, a driver collects with a PIN, both sides confirm, and you can export the record.

## 3. Do Not Build Before the Pilot
Photos, map view, camera scanner, dashboard, member invites (all P1); payments, courier tracking, chat, multi-branch UI, PDF reports, Redis, Kubernetes, microservices, paid WhatsApp API, any LLM call.
