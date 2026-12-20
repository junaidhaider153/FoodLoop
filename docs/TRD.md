# Technical Requirements Document (TRD) — FoodLoop v2.0

## 1. System Architecture Evolution

### 1.1 Current v1 Architecture (Incompatible with Vercel)
- Long-running Express HTTP server (`server.listen()`)
- Stateful `Socket.IO` WebSocket server bound to `http.Server`
- In-process `node-cron` scheduler running `* * * * *`
- In-memory `Set<string>` for 30-minute reminder deduplication
- Direct `new PrismaClient()` instantiation without singleton reuse

### 1.2 Target v2.0 Architecture (Vercel + Supabase Cloud-Native)

```mermaid
flowchart TB
  subgraph Client["Browser (React 18 + Vite SPA on Vercel CDN)"]
    UI["Donor & NGO Views + Leaflet Map + QR"]
    TQ["TanStack Query Cache"]
    RTClient["Supabase Realtime Client (Broadcast)"]
  end

  subgraph Vercel["Vercel Platform"]
    API["Express Serverless Function (/api/*)"]
    Cron["Vercel Cron / External Cron -> GET /api/cron/expire"]
    EdgeCache["Vercel Edge Cache (/api/stats s-maxage=60)"]
  end

  subgraph Supabase["Supabase Cloud"]
    Pooler["Supavisor Connection Pooler (Port 6543 / 5432)"]
    PG[("PostgreSQL 15+ (RLS Enabled)")]
    RTServer["Supabase Realtime Broadcast Engine"]
  end

  subgraph External["AI Provider"]
    Gemini["Google Gemini API (gemini-2.5-flash)"]
  end

  UI -->|"HTTPS REST /api/* + Bearer JWT"| API
  UI -->|"GET /api/stats"| EdgeCache
  EdgeCache --> API
  API -->|"Prisma Singleton"| Pooler
  Pooler --> PG
  API -->|"Publish Broadcast Events (Service Role)"| RTServer
  RTServer -->|"WebSocket Push"| RTClient
  RTClient -->|"Invalidate Queries + Toast"| TQ
  API -->|"8s Timeout + Zod + Fallback"| Gemini
  Cron -->|"Bearer CRON_SECRET"| API
```

---

## 2. Deployment Topology Decision

### Recommended Topology: **Single Vercel Project (Unified Monorepo)**
Deploy the entire repository as **one Vercel project** at the repo root:
- **Static Frontend:** Vite builds `frontend/dist` and serves all non-`/api/*` routes (with SPA fallback to `index.html`).
- **Serverless Backend:** `api/index.ts` (or `backend/api/index.ts`) exports the Express app (`createApp()`) handling all `/api/*` requests.

**Why Unified Topology Wins:**
1. **Same-Origin Requests:** Frontend calls `/api/*` directly—zero CORS preflight latency and zero third-party cookie/header issues.
2. **Atomic Deployments:** Frontend and backend changes deploy together in a single preview URL per PR.
3. **Zero Config Drift:** One set of Vercel environment variables.

> **Fallback Support:** `frontend/src/lib/api.ts` will still read `import.meta.env.VITE_API_URL || ""` so the project can optionally be deployed as two separate Vercel projects if desired.

---

## 3. Technical Requirements by Subsystem

### 3.1 Database & Connection Pooling (Supabase + Prisma)
- **Schema:** Keep `url = env("DATABASE_URL")` and `directUrl = env("DIRECT_URL")` in `backend/prisma/schema.prisma`.
- **Pooler Strategy:**
  - `DATABASE_URL`: Supabase **Transaction Pooler** (`port 6543`, `?pgbouncer=true&connection_limit=1`) OR **Session Pooler** (`port 5432`) if interactive `$transaction` requires session mode.
  - `DIRECT_URL`: Direct connection (`port 5432`) used exclusively for `prisma db push` / migrations.
- **Singleton Pattern:** `backend/src/db.ts` MUST cache `PrismaClient` on `globalThis` to reuse connections across warm serverless invocations and local `tsx watch` reloads.
- **Schema Migration (v2.0):** Add `reminderSentAt DateTime?` to `Reservation` and a composite index `@@index([status, deadline, category])` on `Listing`.

### 3.2 Real-Time Messaging (Replacing Socket.IO)
- **Mechanism:** **Supabase Realtime Broadcast** (stateless pub/sub over Supabase's managed WebSocket infrastructure).
- **Security Model:** Because `supabase/setup.sql` enables RLS with zero public policies and FoodLoop uses custom JWTs, do **not** use Postgres Changes on `anon` clients (which would require opening RLS). Instead:
  - Backend publishes Broadcast events using `@supabase/supabase-js` initialized with `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`.
  - Frontend subscribes using `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY`.
- **Channels & Events:**
  - Channel `foodloop:public`:
    - `listing:created` — payload: `{ id, title, quantityAvailable, unit, category }`
    - `listing:updated` — payload: `{ id, status, quantityAvailable }`
  - Channel `foodloop:user:<userId>`:
    - `notification:new` — payload: `{ id, message, type, listingId }`
    - `reservation:updated` — payload: `{ id, listingId, status }`
- **Payload Minimization:** Broadcast payloads must contain only non-sensitive metadata/IDs needed to trigger TanStack Query invalidation and toast messages; full authenticated data is always fetched over JWT-protected `/api/*` endpoints.
- **Graceful Degradation:** If `VITE_SUPABASE_URL` is not configured, the frontend silently falls back to TanStack Query polling (`refetchInterval: 30_000`) so the app still functions seamlessly.

### 3.3 Scheduled Expiry & Pickup Reminders (Replacing `node-cron`)
- **Endpoint:** `GET /api/cron/expire`
- **Authentication:** Requires header `Authorization: Bearer <CRON_SECRET>`. Returns `401 Unauthorized` if missing or invalid. Returns `503` if `CRON_SECRET` is unset in production.
- **Idempotency:** Safe to invoke concurrently or repeatedly. Uses atomic DB updates and checks `reminderSentAt: null` before creating 30-minute reminder notifications, then sets `reminderSentAt: new Date()`.
- **Scheduling Options:**
  - **Vercel Pro:** `vercel.json` cron (`* * * * *` or `*/5 * * * *`).
  - **Vercel Hobby (Free Tier):** Vercel Hobby limits crons to once per day (`0 0 * * *`). To achieve 1–5 minute expiry resolution on free tier, configure either **Supabase `pg_cron` + `pg_net`** or an external free scheduler (e.g., cron-job.org / GitHub Actions) to call `GET https://<domain>/api/cron/expire` with the `CRON_SECRET` header every 5 minutes.

### 3.4 AI/ML Service Requirements (`aiService.ts`)
- **Model:** `gemini-2.5-flash` via `@google/genai`.
- **Timeout Guard:** Wrap `ai.models.generateContent` in a strict **8,000 ms timeout** (`Promise.race` or `AbortController`) so Vercel's 10s Hobby function limit is never breached.
- **Validation:** Retain strict Zod schema (`parsedListingSchema`) + deterministic `fallbackParseListing()`.
- **Caching:** Add `res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=120")` on `GET /api/stats` so Vercel Edge caches impact statistics and AI summaries globally.

### 3.5 Security & Rate Limiting
- **HTTP Headers:** Add `helmet()` middleware in `backend/src/app.ts`.
- **Production Secret Check:** In `backend/src/config.ts`, throw a fatal error on startup if `NODE_ENV === "production"` and `JWT_SECRET` is empty or equals `"change-me-in-production"`.
- **Rate Limiting:** Apply `express-rate-limit` (or lightweight sliding-window middleware):
  - `/api/ai/*`: max 20 requests / 15 minutes per IP/user.
  - `/api/auth/login` & `/api/auth/register`: max 15 requests / 15 minutes per IP.
  - Note: In serverless environments, in-memory rate limiters apply per warm instance (best-effort defense); document Upstash Redis / Supabase table backing as an optional upgrade for high-scale abuse prevention.
- **CORS:** Allow `config.clientOrigin` (comma-separated list support for production + Vercel preview URLs).

### 3.6 Geo-Query Performance
- In `listingService.ts`, when `maxDistanceKm`, `lat`, and `lng` are provided, compute a lat/lng bounding box (`±deltaLat`, `±deltaLng`) and apply `lat: { gte, lte }, lng: { gte, lte }` inside the Prisma `where` clause before running exact Haversine filtering in JS.

---

## 4. Environment Variable Matrix

| Variable | Scope | Required | Description |
|---|---|---|---|
| `DATABASE_URL` | Backend / Vercel | Yes | Supabase Postgres pooled connection URL |
| `DIRECT_URL` | Backend / Local CI | Yes | Supabase Postgres direct URL (for `prisma db push`) |
| `JWT_SECRET` | Backend / Vercel | Yes | 32+ char random secret for JWT signing |
| `CRON_SECRET` | Backend / Vercel | Yes (Prod) | Secret bearer token protecting `/api/cron/expire` |
| `CLIENT_ORIGIN` | Backend / Vercel | Yes | Allowed CORS origin(s), e.g., `https://foodloop.vercel.app` |
| `GEMINI_API_KEY` | Backend / Vercel | Optional | Google Gemini API key (falls back deterministically if omitted) |
| `GEMINI_MODEL` | Backend / Vercel | Optional | Default: `gemini-2.5-flash` |
| `SUPABASE_URL` | Backend / Vercel | Optional* | Supabase project URL for server-side Realtime Broadcast |
| `SUPABASE_SERVICE_ROLE_KEY` | Backend / Vercel | Optional* | Service role key for server-side Realtime Broadcast |
| `VITE_API_URL` | Frontend / Vercel | Optional | Empty `""` for unified deploy; full backend URL for split deploy |
| `VITE_SUPABASE_URL` | Frontend / Vercel | Optional* | Supabase project URL for client Realtime subscription |
| `VITE_SUPABASE_ANON_KEY` | Frontend / Vercel | Optional* | Supabase anon key for client Realtime subscription |

*\*Required for live push updates; if omitted, frontend degrades cleanly to 30s polling.*

---

## 5. Non-Functional Requirements & Performance Budgets

- **Bundle Size:** Frontend initial JS gzipped < 250 KB (code-split Leaflet & Recharts routes via `React.lazy` if bundle exceeds budget).
- **API Response Time:** Non-AI endpoints < 300ms P95; AI Smart Fill < 3s P95 (hard cap 8s before fallback).
- **Type Safety:** Zero TypeScript errors (`tsc --noEmit`) across both `backend` and `frontend`.
- **Accessibility:** Keyboard navigable dialogs (`ReserveDialog`), ARIA labels on icon buttons (`NotificationBell`, `ThemeToggle`), WCAG AA contrast in light & dark themes.
