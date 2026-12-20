# Google Antigravity Execution Playbook — FoodLoop v2.0

Run these 5 prompts **one phase at a time** inside **Google Antigravity**. Always let Antigravity run `npm run build` and `npm test` at the end of each phase before moving to the next.

---

## Phase 1: Serverless Backend, Prisma Singleton & Vercel Routing

> Read `AGENT.md`, `docs/TRD.md`, and `docs/TDD.md` first. Implement **Phase 1**:
> 1. Refactor `backend/src/db.ts` to use the `globalThis` PrismaClient singleton pattern.
> 2. Update `backend/src/config.ts` to support `cronSecret`, `supabaseUrl`, `supabaseServiceRoleKey`, and comma-separated `CLIENT_ORIGIN`, and throw an error on startup if `NODE_ENV === "production"` and `JWT_SECRET` is still `"change-me-in-production"`.
> 3. Add `helmet` to `backend/src/app.ts` and export the configured Express `app`.
> 4. Create the Vercel serverless entrypoint at `api/index.ts` (exporting the Express app as default) and create root `vercel.json` per `docs/TDD.md`, while keeping `backend/src/index.ts` working for local `npm run dev`.
> 5. Update `frontend/src/lib/api.ts` to support `import.meta.env.VITE_API_URL || ""`.
> Run `npm run build` and `npm test` to confirm everything passes.

---

## Phase 2: Replace Socket.IO with Supabase Realtime Broadcast

> Implement **Phase 2** per `docs/TRD.md` and `docs/TDD.md`:
> 1. Remove `socket.io` from `backend/package.json` and `socket.io-client` from `frontend/package.json`, and install `@supabase/supabase-js` in `frontend`.
> 2. Create `backend/src/lib/realtime.ts` implementing `emitBroadcast(event, payload)` and `emitToUser(userId, event, payload)` using Supabase's stateless HTTP Broadcast API (`POST ${SUPABASE_URL}/realtime/v1/api/broadcast`) with graceful no-op when env vars are unset.
> 3. Update all backend imports (`listingService.ts`, `reservationService.ts`, `notificationService.ts`, `expiryJob.ts`) from `../socket` to `../lib/realtime`, and remove `backend/src/socket.ts`.
> 4. Replace `frontend/src/lib/socket.ts` with Supabase Realtime Broadcast subscriptions on `foodloop:public` and `foodloop:user:${user.id}` (invalidating the same TanStack Query keys and triggering Sonner toasts), with a 30s React Query polling fallback if `VITE_SUPABASE_URL` is unset.
> 5. Remove `/socket.io` proxy from `frontend/vite.config.ts`.
> Run `npm run build` and `npm test`.

---

## Phase 3: Serverless Cron & Persistent Reminder Deduplication

> Implement **Phase 3** per `docs/TDD.md`:
> 1. Add `reminderSentAt DateTime?` and `@@index([status, reminderSentAt])` to `Reservation`, plus `@@index([status, deadline, category])` to `Listing` in `backend/prisma/schema.prisma`.
> 2. Remove `node-cron` from `backend/package.json` and remove the in-memory `remindedReservations` Set from `backend/src/services/expiryJob.ts`.
> 3. Update `runExpiry()` in `backend/src/services/expiryJob.ts` to query `reminderSentAt: null` and atomically set `reminderSentAt: now` via `updateMany` before sending each 30-minute reminder, returning `{ expiredCount, remindersSent }`.
> 4. Create `backend/src/routes/cron.ts` exposing `GET /api/cron/expire` protected by `Authorization: Bearer ${config.cronSecret}` and mount it at `/api/cron` in `backend/src/app.ts`.
> Run `npm run prisma:generate -w backend`, `npm run build`, and `npm test`.

---

## Phase 4: AI Timeout, Rate Limiting, Edge Caching & Geo Optimization

> Implement **Phase 4** per `docs/TRD.md` and `docs/TDD.md`:
> 1. Add an 8,000 ms timeout guard around the Gemini API call in `backend/src/services/aiService.ts` so timeouts seamlessly trigger deterministic fallback.
> 2. Install `express-rate-limit` in `backend` and apply rate limiting to `/api/ai/*` (20 req/15 min) and `/api/auth/login` + `/api/auth/register` (15 req/15 min), bypassed cleanly when `NODE_ENV === "test"`.
> 3. Add `Cache-Control: public, s-maxage=60, stale-while-revalidate=120` to `GET /api/stats` in `backend/src/routes/stats.ts`.
> 4. Add a lat/lng bounding-box pre-filter inside `getAvailableListingsForNgo()` in `backend/src/services/listingService.ts` before Haversine distance calculation.
> Run `npm run build` and `npm test`.

---

## Phase 5: Expanded Tests, GitHub Actions CI & README Polish

> Implement **Phase 5** per `docs/TDD.md`:
> 1. Add `backend/tests/v2.test.ts` covering: `/api/cron/expire` auth (401/200), reminder deduplication idempotency, AI timeout fallback, `/api/stats` Cache-Control header, and geo bounding-box filtering.
> 2. Create `.github/workflows/ci.yml` running `npm ci`, `prisma generate`, TypeScript checks for `backend` and `frontend`, `npm run build`, and `npm test` against a GitHub Actions Postgres 15 service container.
> 3. Update `backend/.env.example` with `CRON_SECRET`, `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY`, and update `README.md` with the new v2.0 Mermaid architecture diagram and link to `docs/DEPLOYMENT.md`.
> Run `npm run build` and `npm test` and summarize all changed files.
