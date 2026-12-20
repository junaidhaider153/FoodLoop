# FoodLoop — Surplus Food Rescue Platform (v2.0)

FoodLoop is an open-source, real-time surplus food rescue platform connecting restaurants, bakeries, and food shops (**Donors**) with nearby charities (**NGOs**) before food collection deadlines expire.

Built for **serverless cloud deployment on Vercel + Supabase**, FoodLoop features:
- **Supabase Postgres + Prisma** (singleton client, Row Level Security enabled via `supabase/setup.sql`)
- **Supabase Realtime Broadcast** (stateless HTTP broadcast on the server, WebSocket subscriptions on the client with automatic 30-second TanStack Query polling fallback)
- **Race-Safe Reservations** (atomic `prisma.$transaction` decrements, 4-digit pickup codes & QR handover)
- **Serverless Expiry & Reminders** (`GET /api/cron/expire` secured by `CRON_SECRET` with DB-backed `reminderSentAt` deduplication)
- **AI Smart Fill & Impact Summary** (`@google/genai` with an 8-second timeout guard and deterministic offline fallback)
- **Production Hardening** (`helmet`, rate limiting on auth & AI routes, Edge `Cache-Control` on `/api/stats/impact`, SQL geo bounding-box pre-filtering)

## Architecture (v2.0)

```mermaid
flowchart TB
  subgraph Client["Browser (React 18 + Vite SPA on Vercel CDN)"]
    UI["Donor & NGO Views + Leaflet Map + QR"]
    TQ["TanStack Query (30s Fallback Polling)"]
    RTClient["Supabase Realtime Broadcast Client"]
  end

  subgraph Vercel["Vercel Platform"]
    API["Express Serverless API (/api/*)"]
    Cron["Vercel Cron / Supabase pg_cron -> GET /api/cron/expire"]
    Edge["Vercel Edge Cache (GET /api/stats/impact, s-maxage=60)"]
  end

  subgraph Supabase["Supabase Cloud"]
    Pooler["Supavisor Pooler (6543 / 5432)"]
    PG[("PostgreSQL (RLS Enabled)")]
    RTServer["Supabase Realtime Broadcast"]
  end

  subgraph AI["AI Layer"]
    Gemini["Google Gemini (8s Timeout + Offline Fallback)"]
  end

  UI -->|"HTTPS /api/* + Bearer JWT"| API
  UI -->|"GET /api/stats/impact"| Edge
  Edge --> API
  API -->|"Prisma Singleton"| Pooler
  Pooler --> PG
  API -->|"HTTP Broadcast (Service Role)"| RTServer
  RTServer -->|"WebSocket Push"| RTClient
  RTClient -->|"Invalidate Queries + Toast"| TQ
  API -->|"Zod + Fallback"| Gemini
  Cron -->|"Bearer CRON_SECRET"| API
```

## Quick Start (Local Development)

Prerequisites: **Node.js 20+**, **npm 9+**, and a **Supabase** project.

1. Create a project at [supabase.com](https://supabase.com).
2. In **Connect → ORMs → Prisma**, copy:
   - **Transaction pooler** (port `6543`, ending in `?pgbouncer=true`) → `DATABASE_URL`
   - **Direct / Session pooler** (port `5432`) → `DIRECT_URL`
   - *Tip:* Percent-encode special characters in your DB password (`@` → `%40`, `#` → `%23`, etc.). If interactive `prisma.$transaction` calls time out on port `6543`, use the session pooler (port `5432`) for `DATABASE_URL` as well.
3. Copy `backend/.env.example` → `backend/.env` and fill in your values. Optionally copy `frontend/.env.example` → `frontend/.env` to enable live Supabase Realtime push locally (if omitted, the frontend automatically polls every 30 seconds).
4. Run the two-command start:

```bash
npm run setup
npm run dev
```

`npm run setup` installs all workspace dependencies, generates the Prisma client, pushes `backend/prisma/schema.prisma` (`DIRECT_URL`), applies `supabase/setup.sql` (enabling Row Level Security on `users`, `listings`, `reservations`, and `notifications`), and seeds demo data.

- **Backend API:** `http://localhost:4000`
- **Frontend Web:** `http://localhost:5173` (Vite proxies `/api` to port `4000`)

### Useful Commands

```bash
npm run dev                         # Start backend API + frontend Vite dev server
npm test                            # Run backend Vitest + Supertest suites (flow.test.ts + v2.test.ts)
npm run build                       # Type-check & build both backend and frontend
npm run prisma:generate -w backend  # Regenerate Prisma Client after schema changes
npm run db:push -w backend          # Push Prisma schema to Supabase Postgres (DIRECT_URL)
npm run supabase:sql -w backend     # Apply Row Level Security SQL (supabase/setup.sql)
npm run seed                        # Clear app tables and re-seed demo data
```

## Production Deployment (Vercel + Supabase)

See the step-by-step runbook in [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) for deploying the unified monorepo (`vercel.json` + `api/index.ts`), setting environment variables, and scheduling 5-minute expiry checks via Supabase `pg_cron` + `pg_net`.

## Demo Accounts

All demo accounts use password: `password123`

| Role | Name | Email |
|---|---|---|
| DONOR | Sunrise Bakery | `bakery@demo.com` |
| DONOR | Al-Noor Restaurant | `restaurant@demo.com` |
| NGO | Hope NGO | `hope@demo.com` |
| NGO | Roshni Trust | `roshni@demo.com` |

## 7-Step Demo Walkthrough

1. Log in as `bakery@demo.com` (`password123`).
2. Click **New listing**, enter `20 meals, baked this morning` in **Smart Fill**, click **Smart fill**, review, check the food-safety box, and publish.
3. Open a second browser window, log in as `hope@demo.com` (`password123`), and see the listing appear in the feed and on the map. Reserve all **20 meals**.
4. Switch back to the bakery window: a live toast and notification appear, and the status updates to **RESERVED**.
5. In the NGO window, open **My Reservations**, view the 4-digit pickup code & QR code, and click **Mark as picked up**. Both views update to **COLLECTED**.
6. Open **Impact** (`/impact` → `GET /api/stats/impact`) to see **Meals Rescued** increase by 20 along with the impact summary.
7. *(Bonus)* Create a short-deadline listing and invoke `GET /api/cron/expire` with `Authorization: Bearer <CRON_SECRET>` to watch it flip to **EXPIRED** with donor/NGO notifications.

## Documentation & Contributing

- [`docs/PRD.md`](docs/PRD.md) — Product Requirements Document
- [`docs/TRD.md`](docs/TRD.md) — Technical Requirements Document
- [`docs/TDD.md`](docs/TDD.md) — Technical Design & Test-Driven Development Spec
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) — Vercel + Supabase Deployment Runbook
- [`CONTRIBUTING.md`](CONTRIBUTING.md) — Contribution guidelines & PR checklist

## Design Notes

- **Row Level Security:** `supabase/setup.sql` enables RLS with zero public policies on `users`, `listings`, `reservations`, and `notifications`. All table reads/writes flow through the JWT-authenticated Express API via Prisma; Supabase Realtime carries only minimal non-sensitive Broadcast event metadata (`id`, `status`, `title`, etc.).
- **Default Region:** Default map center is Faisalabad, Pakistan (`31.4504, 73.1350`).
