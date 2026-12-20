# Technical Design & Test-Driven Development Spec (TDD) — FoodLoop v2.0

This document provides the exact file-by-file engineering design and test plan for migrating FoodLoop to Vercel + Supabase.

---

## 1. Database Schema Design (`backend/prisma/schema.prisma`)

### Required Diff
Add `reminderSentAt` to `Reservation` and optimize `Listing` indexes:

```prisma
model Listing {
  // ... existing fields ...
  @@index([status, deadline])
  @@index([status, deadline, category])
  @@map("listings")
}

model Reservation {
  id             String    @id @default(cuid())
  listingId      String
  listing        Listing   @relation(fields: [listingId], references: [id])
  ngoId          String
  ngo            User      @relation("NgoReservations", fields: [ngoId], references: [id])
  quantity       Int
  pickupCode     String
  status         String    @default("RESERVED") // RESERVED | COLLECTED | CANCELLED | EXPIRED
  reservedAt     DateTime  @default(now())
  collectedAt    DateTime?
  reminderSentAt DateTime?

  @@index([status, reminderSentAt])
  @@map("reservations")
}
```

---

## 2. File-by-File Implementation Design

### 2.1 Prisma Singleton (`backend/src/db.ts`)
Replace direct instantiation with global caching:
```ts
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
```

### 2.2 Serverless Entry Point (`backend/src/index.ts` & Root `api/index.ts`)
- Export `app = createApp()` as default from `backend/src/app.ts` (or `api/index.ts` at repo root).
- Keep `backend/src/index.ts` for local development (`npm run dev`), gated by `if (!process.env.VERCEL)` so it never calls `server.listen()` in serverless mode.
- Add root `vercel.json`:
```json
{
  "version": 2,
  "buildCommand": "npm run prisma:generate -w backend && npm run build -w frontend",
  "outputDirectory": "frontend/dist",
  "rewrites": [
    { "source": "/api/(.*)", "destination": "/api/index" },
    { "source": "/(.*)", "destination": "/index.html" }
  ],
  "crons": [
    {
      "path": "/api/cron/expire",
      "schedule": "0 0 * * *"
    }
  ]
}
```
*(Note: `0 0 * * *` works on Vercel Hobby; upgrade to `* * * * *` on Pro or pair with Supabase `pg_cron` / external 5-min ping.)*

### 2.3 Supabase Realtime Broadcast (`backend/src/lib/realtime.ts`)
Replaces `backend/src/socket.ts`:
- Function signatures remain drop-in compatible with existing services:
  - `emitBroadcast(event: string, payload: unknown): Promise<void>`
  - `emitToUser(userId: string, event: string, payload: unknown): Promise<void>`
- Implementation uses Supabase Realtime HTTP Broadcast API (`POST ${SUPABASE_URL}/realtime/v1/api/broadcast`) with `apikey` and `Authorization: Bearer ${SUPABASE_SERVICE_ROLE_KEY}`.
  - **Why HTTP Broadcast API instead of opening a WebSocket in Serverless?** Opening a WebSocket per serverless invocation adds 300–600ms latency and risks socket leaks. Supabase's HTTP Broadcast endpoint is stateless, fires in ~50ms, and works natively in Vercel Serverless Functions!
- If `SUPABASE_URL` or `SUPABASE_SERVICE_ROLE_KEY` is missing (e.g., during unit tests or offline dev), log once and no-op cleanly without throwing.

### 2.4 Frontend Realtime Client (`frontend/src/lib/realtime.ts`)
Replaces `frontend/src/lib/socket.ts`:
- Uses `@supabase/supabase-js` (`createClient(VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY)`).
- Subscribes to two channels when authenticated:
  1. `foodloop:public` → listens for `listing:created`, `listing:updated`.
  2. `foodloop:user:${user.id}` → listens for `notification:new`, `reservation:updated`.
- On event receipt: invalidates the exact same TanStack Query keys (`["listings"]`, `["notifications"]`, `["reservations"]`, `["stats"]`) and displays Sonner toasts.
- Cleanup: Calls `supabase.removeChannel(ch)` on unmount/logout.
- Fallback: If Supabase env vars are absent, enables `refetchInterval: 30_000` via React Query defaults.

### 2.5 Cron Route & Persistent Reminders (`backend/src/routes/cron.ts` & `expiryJob.ts`)
- Mount `cronRouter` at `/api/cron` in `backend/src/app.ts`.
- `GET /api/cron/expire`:
  - Checks `req.headers.authorization === \`Bearer ${config.cronSecret}\``.
  - Calls `const result = await runExpiry()`.
  - Returns `200 OK` with `{ ok: true, expiredListings: result.expiredCount, remindersSent: result.remindersSent, timestamp: new Date().toISOString() }`.
- In `backend/src/services/expiryJob.ts`:
  - Remove `import cron from "node-cron"` and `const remindedReservations = new Set<string>()`.
  - Query upcoming reservations with `reminderSentAt: null`.
  - Atomically claim reminder sending via `prisma.reservation.updateMany({ where: { id: res.id, reminderSentAt: null }, data: { reminderSentAt: now } })`. Only create notification if `count === 1` (prevents duplicate reminders even if two cron calls overlap!).

### 2.6 AI Hardening (`backend/src/services/aiService.ts` & `routes/ai.ts`)
- Add 8,000 ms timeout wrapper around `ai.models.generateContent(...)`.
- On timeout or API error, log warning and immediately invoke `fallbackParseListing()` or fallback impact text.
- Add `express-rate-limit` on `/api/ai/parse-listing` (20 req / 15 min) and `/api/auth/*` (15 req / 15 min).
- Add `Cache-Control: public, s-maxage=60, stale-while-revalidate=120` in `backend/src/routes/stats.ts`.

### 2.7 Frontend API Base URL (`frontend/src/lib/api.ts`)
- Define `const API_BASE = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");`
- Update fetch call from `` fetch(`/api${path}`) `` to `` fetch(`${API_BASE}/api${path}`) ``.

---

## 3. Test-Driven Development (TDD) Strategy

### 3.1 Automated Test Suite (`backend/tests/flow.test.ts` + new `backend/tests/v2.test.ts`)

| Test Case | Type | Assertion |
|---|---|---|
| **Existing 7 Flow Tests** | Integration | Register/login, create listing, Smart Fill, concurrent reservation 409 guard, QR collect, expiry, impact stats all pass unchanged. |
| **Cron Auth Guard** | Integration | `GET /api/cron/expire` returns `401` without header or with wrong token; returns `200` with valid `CRON_SECRET`. |
| **Cron & Reminder Idempotency** | Integration | Calling `runExpiry()` twice for a reservation due in 15 min creates **exactly 1** reminder notification and sets `reminderSentAt`. |
| **AI Timeout Fallback** | Unit | Mocking a slow (>8s) or rejecting Gemini call still returns HTTP `200` with `source: "fallback"` and valid schema. |
| **Geo Bounding Box** | Unit/Integration | Listing 50km away is excluded when `maxDistanceKm=10`; listing 2km away is included with accurate `distanceKm`. |
| **Stats Cache Header** | Integration | `GET /api/stats` includes `Cache-Control` header with `s-maxage=60`. |
| **Rate Limit Enforcement** | Integration | Exceeding auth/AI rate limit returns HTTP `429` with JSON error message. |
| **Realtime No-Op Safety** | Unit | `emitBroadcast` and `emitToUser` resolve cleanly without throwing when Supabase Realtime env vars are unset. |

### 3.2 CI/CD Quality Gate (`.github/workflows/ci.yml`)
Every push and Pull Request to `main` must run:
1. `npm ci`
2. `npm run prisma:generate -w backend`
3. `npx tsc --noEmit -p backend/tsconfig.json`
4. `npx tsc --noEmit -p frontend/tsconfig.json`
5. `npm run build`
6. `npm test` (against ephemeral PostgreSQL service container in GitHub Actions so tests run without touching production Supabase!)

### 3.3 Manual Pre-Launch Smoke Test Checklist
1. Register a new Donor & NGO on the live Vercel URL.
2. Create a listing using **Smart Fill** (verify `source: "ai"` with Gemini key, and `"fallback"` when key is removed).
3. Verify the listing appears live on the NGO's browser tab **without page refresh** via Supabase Realtime Broadcast.
4. Reserve partial quantity; verify Donor receives instant toast + notification bell badge increment.
5. Verify QR code & 4-digit pickup code transitions status to `COLLECTED`.
6. Trigger `GET /api/cron/expire` via `curl` with `CRON_SECRET`; verify expired listing flips to `EXPIRED`.
