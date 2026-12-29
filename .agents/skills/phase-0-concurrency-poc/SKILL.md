---
name: phase-0-concurrency-poc
description: "Phase 0 vertical proof: scaffold apps/api, apps/worker, apps/web, run Drizzle migrations + PostGIS init, and pass the 100-portion concurrent reservation proof gate."
---
# /phase-0-concurrency-poc — Prove Concurrency Before UI (T0.1–T0.5)

Execute `T0.1` to `T0.5` from `docs/DEVELOPMENT_PLAN.md`, one ticket per chat.
1. Scaffold the three apps; add test database guard, ESLint, Vitest with `unplugin-swc` for NestJS.
2. `pnpm db:setup` on an empty database (17 tables).
3. `ReservationEngineService`: create, accept, cancel, expireHold (TDD §2–3).
4. `tests/concurrency/reservation-race.spec.ts`, then fill `reports/phase0_concurrency_poc.md`.
Do not start Phase 1 until Gate G0 passes with the suite actually running.
