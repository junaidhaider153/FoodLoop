<p align="center">
  <img src="apps/web/public/foodloop-logo.svg" alt="FoodLoop v1.5" width="320" />
</p>

<h3 align="center">Concurrency-Safe, Location-Aware Surplus Food Rescue for Punjab, Pakistan</h3>

<p align="center">
  <img src="https://img.shields.io/badge/version-v1.5.0-2F5D3A?style=for-the-badge" alt="Version v1.5.0" />
  <img src="https://img.shields.io/badge/Node.js-24_LTS-2b3022?style=for-the-badge&logo=node.js&logoColor=white" alt="Node 24" />
  <img src="https://img.shields.io/badge/Next.js-16_+_Tailwind_v4-2b3022?style=for-the-badge&logo=next.js&logoColor=white" alt="Next.js 16" />
  <img src="https://img.shields.io/badge/NestJS-12-FF7A3D?style=for-the-badge&logo=nestjs&logoColor=2b3022" alt="NestJS 12" />
  <img src="https://img.shields.io/badge/PostgreSQL_16-PostGIS-FFC93C?style=for-the-badge&logo=postgresql&logoColor=2b3022" alt="PostgreSQL 16 + PostGIS" />
  <img src="https://img.shields.io/badge/License-MIT-4C8C3A?style=for-the-badge" alt="MIT License" />
</p>

---

## What FoodLoop Does

**FoodLoop** is an open-source, concurrency-safe food waste rescue and donation coordination platform connecting **verified food businesses** (bakeries, restaurants, caterers) with **verified recipient NGOs and welfare organizations**, built first for **Punjab, Pakistan**.

Instead of relying on ad-hoc WhatsApp groups where batches get double-booked or expire unclaimed, FoodLoop enforces row-locked inventory in PostgreSQL, protects donor and shelter privacy with `~400m` PostGIS discovery fuzzing, verifies Punjab PFA 15% shelf-life thresholds before publishing, and completes driver pickups via single-use **QR + 6-digit PIN** handovers without requiring delivery drivers to create accounts.

---

## Core Highlights

- **Bold Neo-Brutalist UI (23 Routes, `360×800` Mobile-First):** Crafted with `Anton`, `Bricolage Grotesque`, `Noto Naskh Arabic`, tactile hard-shadow primitives, and hydration-safe motion components (`CountUp`, `Reveal`, `Stamp`, `PageTransition`) respecting `prefers-reduced-motion`.
- **Full English + Urdu (`dir="rtl"`) Localization:** Powered by `next-intl` with **707 matched keys** across every route, error/loading/404 screen, status chip, and drawer — keeping 6-digit PINs, QR tokens, emails, and coordinates locked to `dir="ltr"`.
- **Built-In LoopBot + Opt-In Phase 4 AI Assistant:**
  - **LoopBot:** Floating, zero-API-key bilingual chatbot (**English, Urdu, Roman Urdu**) with deep-link navigation pills and strict safety refusals.
  - **Opt-In Phase 4 AI (`AI_ASSISTANT_ENABLED=false` safe-off default):** Vercel AI SDK bilingual listing draft extractor (with deterministic fallback & PII scrubber) and read-only MCP expiry-risk triage — permanently forbidden from certifying food safety or mutating reservations.
- **Zero Double-Booking & Deadlock-Free Concurrency:** PostgreSQL `SELECT ... FOR UPDATE` with strict `organizations → donations → reservations` lock ordering, `lock_timeout = '3s'`, `statement_timeout = '5s'`, `CHECK (0 <= collected <= committed <= total)`, `Idempotency-Key` enforcement, and 3-hold / 5-open NGO caps.
- **Regulatory Honesty & Privacy (Punjab PFA + PECA):**
  - Blocks Bakery, Dough-Based, Dairy, and Sweets listings with `<15%` remaining shelf life at collection deadline (Punjab PFA 2019 Regulations).
  - Admin verification captures PFA License, Punjab Charity Commission (PCC) registration, and mandatory NACTA screening.
  - Private document storage (magic-byte validated, `<=5m` audited signed URLs), `90d`/`365d` automated PECA retention purge, `pnpm admin:erase-user` anonymization, and formula-safe quarterly PFA Schedule I/II CSV exports with completed-only unit-separated totals.
- **Zero-Cloud Portability:** Local development and CI run cleanly with zero external cloud accounts (`local_jwt` auth, PostgreSQL + PostGIS, S3-compatible SeaweedFS, SMTP Mailpit, VAPID Web Push, and opt-in WhatsApp `WEBHOOK` channel).

---

## Architecture & Tech Stack

| Workspace / Dir | Stack | Responsibility |
| :--- | :--- | :--- |
| `apps/web` | Next.js 16 (App Router), React 19, Tailwind v4, `next-intl` | 23-route neo-brutalist frontend, Urdu RTL, PWA `sw.js`, LoopBot widget |
| `apps/api` | NestJS 12, PostgreSQL (`pg`), AWS S3 SDK, Vercel AI SDK | Modular monolith REST API (`/api/v1`), Swagger (`/api/docs`), transactional reservation engine |
| `apps/worker` | NestJS 12, `nodemailer`, `web-push`, S3 SDK | 60s expiry sweep + at-most-once expiry-risk nudges, 5s `SKIP LOCKED` outbox dispatcher (SMTP/Web Push/Webhook), hourly PECA retention purge |
| `packages/contracts` | TypeScript, Zod v4 | Single source of truth for enums, API schemas, pure state machine, PFA 15% shelf-life helper, and AI guardrails |
| `database/` | Drizzle ORM + PostgreSQL 16 + PostGIS 3.5 | Authoritative schema (`schema.ts`), additive SQL migrations, PostGIS SRID 4326 GiST indexes & append-only audit triggers |
| `configs/` | YAML | Executable policy configs (`reservation_policy.yaml`, `geospatial.yaml`, `compliance_punjab.yaml`, `agent.yaml`) |
| `infra/` | Docker, Caddy, GitHub Actions | Multi-stage Dockerfiles (`api`, `worker`, `web`, `migrate`), `docker-compose.prod.yml`, UFW firewall, and encrypted backup/restore drill scripts |

Additional reference documentation:
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md) · [docs/API_DOCUMENTATION.md](docs/API_DOCUMENTATION.md)
- [docs/AI_AGENT_ARCHITECTURE.md](docs/AI_AGENT_ARCHITECTURE.md) · [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) · [docs/RUNBOOK_BACKUP_RESTORE.md](docs/RUNBOOK_BACKUP_RESTORE.md)
- Measured benchmark evidence: [reports/phase0_concurrency_poc.md](reports/phase0_concurrency_poc.md) · [reports/phase3_load_test.md](reports/phase3_load_test.md)

---

## Quick Start (Local Development)

### Prerequisites
- **Node.js 24 LTS** (see `.nvmrc`) & **pnpm 10+** (`corepack enable`)
- **PostgreSQL 16 + PostGIS 3.5** (either via `docker compose up -d` or a local PostgreSQL installation with `foodloop` and `foodloop_test` databases)

### 1. Install & Configure
```bash
cp .env.example .env
pnpm install
```

### 2. Initialize Database & Seed Punjab Demo Data
```bash
pnpm db:setup
pnpm run db:seed-demo
```

### 3. Boot API, Worker & Web
```bash
pnpm run dev
```

- **Web App:** `http://localhost:3000`
- **API Base:** `http://localhost:4000/api/v1`
- **OpenAPI / Swagger:** `http://localhost:4000/api/docs`

### Seeded Local Demo Accounts (`scripts/seed-demo.mjs`)
All local demo accounts use password `DemoPass1234!` (override via `DEMO_SEED_PASSWORD`):

| Role | Email | Notes |
| :--- | :--- | :--- |
| Platform Admin | `admin@demo.foodloop.local` | Access `/admin/organizations` & `/admin/disputes` |
| Approved Food Donor | `donor@demo.foodloop.local` | Owns 2 live Lahore demo listings (`100` Biryani portions, `40` Bakery packs) |
| Approved Recipient NGOs | `ngo1@demo.foodloop.local`, `ngo2@demo.foodloop.local`, `ngo3@demo.foodloop.local` | Verified Lahore NGOs for partial reservation & QR+PIN handover testing |

---

## Testing & Quality Gates

All test suites run against a dedicated local `TEST_DATABASE_URL` (`foodloop_test`) guarded by `scripts/db-guard.mjs` with zero external cloud keys required:

| Command | What It Verifies | Verified Count |
| :--- | :--- | :--- |
| `pnpm run gate` | Repo/schema/policy consistency, ESLint, TypeScript typecheck (4 workspaces), contract & unit tests (including LoopBot) | **49 / 49** unit tests |
| `pnpm run build` | Production builds for `@foodloop/contracts`, `apps/api`, `apps/worker`, and `apps/web` (23 routes) | **4 / 4** packages |
| `pnpm run test:integration` | Auth, storage, onboarding, admin queue, listings, reservations, expiry sweep, discovery, handover, outbox, disputes, PFA exports, OWASP security (`T-01`–`T-37`), retention/erasure, AI extractor (15/15 evals), triage, and WhatsApp webhook | **50 / 50** tests (19 files) |
| `pnpm run test:concurrency` | 50-NGO parallel race for 100 portions, idempotency storms, hold caps, lock-wait deadline guard, `lock_timeout` retry | **10 / 10** tests |
| `pnpm run test:e2e` | Playwright `360×800` mobile viewport: full donor→NGO rescue lifecycle, retry idempotency, Urdu RTL across 7 routes, and LoopBot widget | **4 / 4** E2E tests |

**Total Automated Verification:** **113 / 113 passing, 0 skipped.**

---

## Deployment

- **Production Containers (GHCR):** Every push to `main` or `v*` tag builds and publishes 4 minimal Alpine images via `.github/workflows/deploy-images.yml`:
  - `foodloop-api` (`infra/docker/api.Dockerfile`)
  - `foodloop-worker` (`infra/docker/worker.Dockerfile`)
  - `foodloop-web` (`infra/docker/web.Dockerfile`)
  - `foodloop-migrate` (`infra/docker/migrate.Dockerfile`)
- **Single-VM Pilot Stack:** Run `docker-compose.prod.yml` behind [infra/caddy/Caddyfile](infra/caddy/Caddyfile) with nightly encrypted `pg_dump` backups and restore drills (`infra/scripts/backup-postgres.sh`, `pnpm run db:restore-drill`). See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).
- **Vercel Frontend:** Set Vercel **Root Directory** to `apps/web` (Node.js `24.x`) and point `API_INTERNAL_ORIGIN` to your hosted `apps/api` URL.

---

## Security & License

- Report vulnerabilities via [SECURITY.md](SECURITY.md) or `security@foodloop.pk`.
- Released under the [MIT License](LICENSE).
