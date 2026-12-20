# AGENT.md — FoodLoop Engineering & Antigravity Guide

This file is the authoritative context and execution contract for AI coding agents (specifically **Google Antigravity**) working on **FoodLoop**. Read this file completely before modifying any code.

---

## 1. Project Overview

**FoodLoop** is an open-source, real-time surplus food rescue platform connecting food **Donors** (restaurants, bakeries, shops) with verified **NGOs** before food collection deadlines expire.

- **Monorepo Layout:** npm workspaces (`backend/`, `frontend/`, `supabase/`, `docs/`)
- **Current Stack:**
  - Backend: Express 4, TypeScript (`tsx`), Prisma 5.22 (Supabase PostgreSQL), `bcryptjs` + JWT, Zod, `@google/genai` (`gemini-2.5-flash` with deterministic offline fallback), Vitest + Supertest.
  - Frontend: React 18, Vite 6, Tailwind CSS 3, TanStack Query, React Router 6, Leaflet/React-Leaflet, Recharts, Framer Motion, `qrcode.react`, Sonner.
  - Database: Supabase Postgres with Row Level Security (RLS) enabled on `users`, `listings`, `reservations`, `notifications` (`supabase/setup.sql`).
- **Target Production Stack:** **Vercel** (Serverless API + Static SPA) + **Supabase** (Postgres + Realtime Broadcast) + **Vercel Cron / pg_cron**.

---

## 2. Repository Map

| Path | Responsibility |
|---|---|
| `backend/src/app.ts` | Express app factory (`createApp()`), CORS, JSON middleware, route mounting |
| `backend/src/index.ts` | Current HTTP server entrypoint (must be refactored for Vercel serverless) |
| `backend/src/db.ts` | Prisma client (must be refactored to global singleton) |
| `backend/src/config.ts` | Env config loader (must validate production secrets) |
| `backend/src/socket.ts` | Current Socket.IO server (must be replaced with Supabase Realtime Broadcast) |
| `backend/src/services/expiryJob.ts` | `runExpiry()` + `node-cron` (must become serverless cron endpoint + DB-backed reminder dedup) |
| `backend/src/services/aiService.ts` | Gemini Smart Fill + Impact Summary with Zod & fallback (needs timeout + rate limiting) |
| `backend/src/services/reservationService.ts` | Atomic Prisma `$transaction` reservations & QR pickup verification |
| `backend/src/services/listingService.ts` | CRUD + Haversine distance filtering |
| `backend/prisma/schema.prisma` | Data model (`User`, `Listing`, `Reservation`, `Notification`) |
| `backend/tests/flow.test.ts` | 7 integration tests (Vitest + Supertest against `schema=test`) |
| `frontend/src/lib/api.ts` | Fetch wrapper (needs `VITE_API_URL` support) |
| `frontend/src/lib/socket.ts` | Socket.IO client hook (must be replaced with Supabase Realtime + polling fallback) |
| `supabase/setup.sql` | RLS enablement SQL |
| `docs/PRD.md` | Product Requirements Document |
| `docs/TRD.md` | Technical Requirements Document |
| `docs/TDD.md` | Technical Design & Test-Driven Development Spec |
| `docs/DEPLOYMENT.md` | Vercel + Supabase Deployment Runbook |
| `docs/ANTIGRAVITY_PROMPTS.md` | Sequenced 5-phase execution prompts |

---

## 3. Non-Negotiable Architectural Invariants

1. **Zero Socket.IO in Production:** Vercel Serverless Functions cannot host persistent Socket.IO WebSocket servers. All real-time updates must use **Supabase Realtime Broadcast** with TanStack Query polling (`refetchInterval`) as a fallback when Supabase Realtime env vars are absent.
2. **Zero In-Memory State for Correctness:** Never rely on in-memory `Set`s, `Map`s, or `node-cron` timers for business logic. Persist reminder state (`reminderSentAt`) in PostgreSQL.
3. **Preserve Race-Safe Reservations:** Never weaken the atomic `prisma.$transaction` + `updateMany({ where: { quantityAvailable: { gte: quantity } } })` guard in `backend/src/services/reservationService.ts`.
4. **Preserve Offline AI Fallback:** `backend/src/services/aiService.ts` MUST always gracefully fall back to deterministic parsing/summary if `GEMINI_API_KEY` is missing, rate-limited, or times out (>8s).
5. **Keep RLS Locked Down:** Do NOT add permissive `anon` read/write RLS policies to `users`, `listings`, `reservations`, or `notifications`. Backend accesses Postgres via Prisma (privileged connection); Realtime uses Broadcast channels rather than exposing raw table rows to the anon key.
6. **Backward-Compatible Local Dev:** `npm run dev` must continue working locally with hot reload and without requiring Vercel CLI.
7. **Green Tests Gate:** Never consider a phase complete until `npm test` and `npm run build` pass with zero TypeScript errors.

---

## 4. Phased Implementation Plan (Follow in Order)

Consult `docs/TDD.md` for exact file diffs and `docs/ANTIGRAVITY_PROMPTS.md` for detailed phase prompts:

- **Phase 1 — Serverless Backend & Prisma Hardening:** Global Prisma singleton (`db.ts`), Vercel serverless entry (`backend/api/index.ts` or conditional `index.ts`), `vercel.json` routing, `helmet`, production `JWT_SECRET` guard, `VITE_API_URL` support in `frontend/src/lib/api.ts`.
- **Phase 2 — Replace Socket.IO with Supabase Realtime Broadcast:** Remove `socket.io` & `socket.io-client`, implement `backend/src/lib/realtime.ts` (Broadcast publisher via `@supabase/supabase-js`), refactor `frontend/src/lib/realtime.ts` (Broadcast subscriber + TanStack Query fallback).
- **Phase 3 — Serverless Cron & Persistent Reminders:** Add `reminderSentAt DateTime?` to `Reservation` in `schema.prisma`, remove `node-cron` & in-memory `Set`, add `GET /api/cron/expire` secured by `CRON_SECRET`, add Vercel Cron config.
- **Phase 4 — AI, Security & Geo Hardening:** Add `AbortSignal.timeout(8000)` to Gemini calls, add rate limiting on `/api/ai/*` and `/api/auth/*`, add Edge `Cache-Control` headers on `/api/stats`, add SQL bounding-box pre-filtering for geo queries.
- **Phase 5 — Automated Testing, CI/CD & Open-Source Polish:** Expand `backend/tests/flow.test.ts` (cron idempotency, reminder dedup, rate limits, AI timeout fallback), add `.github/workflows/ci.yml`, update `README.md`.

---

## 5. Verification Commands

Run these after every phase before committing:

```bash
# Type-check & build both workspaces
npm run build

# Run backend Vitest + Supertest suite
npm test

# Verify Prisma schema formatting & client generation
npm run prisma:generate -w backend
```

---

## 6. Forbidden Anti-Patterns

- Do NOT commit `.env` files, API keys, or Supabase passwords.
- Do NOT disable TypeScript strict checks or use `// @ts-ignore` to silence build errors.
- Do NOT introduce paid third-party services (keep everything open-source / free-tier friendly on Vercel + Supabase).
- Do NOT break existing demo seed accounts (`bakery@demo.com`, `restaurant@demo.com`, `hope@demo.com`, `roshni@demo.com` / `password123`).
