# FoodLoop — Smart Food Waste Rescue & Donation Coordination Platform

[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
![Node.js](https://img.shields.io/badge/node-24%20LTS-brightgreen)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-blue)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16%20%2B%20PostGIS%203.4-336791)

> **Reliable, concurrency-safe, regulatory-aware infrastructure connecting commercial food donors with verified NGOs and welfare organizations—built open-source first, starting in Punjab, Pakistan.**

> **Status: Design and scaffold v1.4. The apps are not built yet.** The schema, shared rules and their tests run. Start with `docs/MVP_FAST_TRACK.md`; what changed is in `docs/REVIEW_REPORT.md`. No performance, latency, delivery-rate, or environmental savings metric is claimed until measured in execution (`docs/TESTING_STRATEGY.md`).

---

## Why FoodLoop Exists

Commercial food operators (restaurants, bakeries, supermarkets, catering halls/marquees) routinely discard safe surplus food at closing time while nearby NGOs and shelters coordinate pickups over fragmented WhatsApp groups and phone calls. FoodLoop replaces informal coordination with:

1. **Transactional Partial-Inventory Engine:** Multiple verified NGOs can concurrently reserve portions of a single bulk listing (e.g., 30 + 40 + 30 of 100 portions) with PostgreSQL row-level locking (`SELECT ... FOR UPDATE`), deterministic lock ordering, idempotency keys, and database `CHECK` invariants (`0 <= collected <= committed <= total`).
2. **Delegated Two-Party Handover (QR + 6-Digit PIN):** NGO coordinators can delegate collection to a field volunteer or driver using an opaque, single-use QR pass paired with a 6-digit fallback PIN—no driver app login required, while preserving two-party verification and partial-collection remainder reconciliation.
3. **Zero-Cloud Self-Hostable Architecture:** One command (`docker compose up -d`) runs PostgreSQL 16 + PostGIS 3.4, SeaweedFS (S3-compatible storage), and Mailpit (local email) with zero external cloud lock-in, while supporting managed R2/Resend in production via hexagonal adapters.
4. **Pakistan / Punjab Regulatory Engineering (`pk-punjab` Region Pack):** Built-in statutory mapping for the **Punjab Food Authority (Disposal of Excess Food) Regulations, 2019** (15% remaining shelf-life guardrail, Schedule I & II CSV export), **Punjab Charity Commission (PCC)** registration verification, **NACTA** proscribed-list audit checklist, and **PECA** data minimization.
5. **Honest AI Boundaries:** Zero AI food-safety or allergen certifications. Post-MVP Phase 4 adds opt-in bilingual Urdu/Roman-Urdu/English draft extraction and expiry-risk triage strictly under human confirmation.

---

## Architecture at a Glance

- **Web App (`apps/web`):** Next.js 16 (App Router, React 19, Turbopack), TypeScript strict, Tailwind CSS v4, `next-intl` (Urdu RTL ready), PWA Web Push (Leaflet map after the pilot).
- **API Modular Monolith (`apps/api`):** NestJS 12, TypeScript strict, Drizzle ORM + explicit parameterized SQL for locks & PostGIS, Zod contracts (`@foodloop/contracts`), Swagger/OpenAPI 3.1.
- **Background Worker (`apps/worker`):** Dedicated worker process running the **Transactional Outbox Dispatcher** (In-App, Email, Web Push, extensible to WhatsApp) and **Expiry Sweep Worker** (`FOR UPDATE SKIP LOCKED`, 60s cadence).
- **Database (`database/`):** PostgreSQL 16 + PostGIS 3.4 (`geometry(Point, 4326)` with functional `::geography` GiST index for `ST_DWithin` radius search).

---

## Start Developing Today

```bash
corepack enable
cp .env.example .env        # then set random secrets
node scripts/check_consistency.mjs
docker compose up -d postgres s3 mailpit
pnpm install && pnpm db:setup && pnpm run gate
```

Then open `foodloop/` in Google Antigravity, run `/bootstrap`, and work ticket by ticket from
`docs/DEVELOPMENT_PLAN.md`. Phase 0 proves 50 parallel reservations cannot over-allocate before any UI is built.
While it is being built, do the user interviews in `docs/RISKS_AND_VALIDATION.md`.

---

## Documentation Map

| Need | Read |
| :--- | :--- |
| What and why | `docs/PRD.md`, `docs/SRS.md`, `docs/UI_SPEC.md`, `docs/RISKS_AND_VALIDATION.md` |
| How | `docs/ARCHITECTURE.md`, `docs/TRD.md`, `docs/TDD.md`, `docs/DATABASE_SCHEMA.md`, `docs/API_DOCUMENTATION.md`, `docs/DECISION_LOG.md` |
| When and in what order | `docs/ROADMAP.md`, `docs/DEVELOPMENT_PLAN.md`, `docs/MVP_FAST_TRACK.md` |
| Quality and operations | `docs/TESTING_STRATEGY.md`, `docs/DEPLOYMENT.md`, `SECURITY.md` |
| Agents and research | `AGENTS.md`, `docs/ANTIGRAVITY_GUIDE.md`, `docs/AI_AGENT_ARCHITECTURE.md`, `docs/RESEARCH_AND_VERIFICATION.md` |
| History and legal | `docs/CHANGELOG.md`, `docs/REVIEW_REPORT.md`, `docs/LESSONS_FROM_PROTOTYPE.md`, `docs/PRIVACY_AND_TERMS_DRAFT.md` |
