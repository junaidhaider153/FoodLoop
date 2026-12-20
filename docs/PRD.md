# Product Requirements Document (PRD) — FoodLoop v2.0 (Production Cloud Edition)

| Field | Details |
|---|---|
| **Product Name** | FoodLoop — Surplus Food Rescue Platform |
| **Version** | 2.0 (Vercel + Supabase Production Release) |
| **Status** | Ready for Implementation |
| **Target Deployment** | Vercel (Frontend + Serverless API) & Supabase (Postgres + Realtime) |
| **Default Region** | Faisalabad, Pakistan (`31.4504, 73.1350`) — globally configurable |

---

## 1. Problem Statement

Restaurants, bakeries, and food retailers discard edible surplus food daily because coordinating last-minute pickups with local charities via phone calls or WhatsApp is slow, fragmented, and error-prone. Meanwhile, local NGOs and shelters struggle with unpredictable food supply and lack real-time visibility into nearby available surplus before spoilage deadlines pass.

**FoodLoop v1** validated the core end-to-end loop locally (Smart Fill AI listing creation, live map feed, race-safe partial/full reservations, QR pickup verification, automated expiry, and impact analytics). However, v1 relies on stateful Node.js primitives (`Socket.IO` WebSockets, in-memory `node-cron`, and in-memory reminder deduplication) that prevent reliable, zero-cost cloud deployment on serverless platforms like Vercel.

**FoodLoop v2.0** re-architects the platform for **cloud-native serverless deployment on Vercel + Supabase**, hardens AI and security workflows, and prepares the repository as a polished, production-grade open-source project.

---

## 2. Target Users & Personas

### 2.1 Food Donor (Bakery, Restaurant, Grocery, Caterer)
- **Goal:** List surplus food in under 30 seconds at closing time with minimal typing, know immediately when an NGO claims it, and verify handover cleanly.
- **Pain Points:** Busy kitchen staff won't fill out 10-field forms; no-shows waste food; liability concerns around food safety windows.
- **Key Features:** AI Smart Fill (`"20 boxes of biryani, cooked at 2pm"` → structured listing + conservative safety deadline), real-time reservation alerts, 4-digit/QR handover confirmation, donor dashboard.

### 2.2 NGO / Charity Coordinator
- **Goal:** Discover nearby safe surplus food before deadlines expire, reserve exact meal quantities without double-booking conflicts, and coordinate volunteer pickups.
- **Pain Points:** Arriving at a venue only to find food already taken or spoiled; lacking clear pickup addresses and countdowns.
- **Key Features:** Live map + list feed filtered by category and distance, atomic reservations (full or partial), 4-digit pickup code + QR pass, 30-minute pickup reminders, reservation history.

### 2.3 Public / Community Stakeholder
- **Goal:** View transparent, verifiable community impact (meals rescued, active donors/NGOs, category breakdown).
- **Key Features:** Public Impact Dashboard with Recharts visualizations and AI-generated narrative summary.

---

## 3. Core Product Capabilities (Baseline + v2.0 Upgrades)

### 3.1 Existing Core Flows (Must Preserve)
1. **Role-Based Auth:** Registration and login for `DONOR` and `NGO` roles with JWT tokens and `bcryptjs` hashing.
2. **AI Smart Fill:** Natural-language text parsed into structured title, quantity, unit, category, allergens, conservative `hours_safe`, and `safety_note` via Gemini (`gemini-2.5-flash`) with deterministic offline fallback.
3. **Interactive Discovery:** NGO feed with OpenStreetMap/Leaflet pins, category filters, distance sorting (Haversine), and live countdown timers.
4. **Race-Safe Reservations:** Atomic quantity decrements supporting partial and full reservations without over-claiming.
5. **QR & Code Handover:** 4-digit pickup code + QR code verified on collection; automatic listing transition to `COLLECTED`.
6. **Automated Expiry & Reminders:** Listings past deadline flip to `EXPIRED`; uncollected reservations expire; 30-minute pickup reminders notify NGOs.
7. **Impact Analytics:** Real-time rescued meal counters, category breakdown chart, and AI-assisted impact summary.

### 3.2 v2.0 Production Requirements (New Scope)
| ID | Requirement | Priority | Acceptance Criteria |
|---|---|---|---|
| **FR-1** | **Serverless Cloud Deployment** | P0 | Full app runs live on Vercel + Supabase with zero persistent Node.js server required. |
| **FR-2** | **Serverless Real-Time Updates** | P0 | Donors and NGOs receive instant live updates (new listings, reservations, collections, expiries, notifications) via Supabase Realtime Broadcast without Socket.IO. |
| **FR-3** | **Reliable Cloud Expiry & Reminders** | P0 | Expiry job runs via secured HTTP cron endpoint (`/api/cron/expire`); 30-min reminders are deduplicated in PostgreSQL (`reminderSentAt`) so they never duplicate across serverless cold starts. |
| **FR-4** | **AI Resilience & Quota Protection** | P1 | `/api/ai/parse-listing` enforces per-user/IP rate limits and an 8-second LLM timeout that seamlessly drops to deterministic fallback rather than returning HTTP 504. |
| **FR-5** | **Edge-Cached Public Impact** | P1 | `/api/stats` returns `Cache-Control` headers for Vercel Edge caching (60s TTL) to eliminate redundant Gemini/DB calls on high traffic. |
| **FR-6** | **Security Hardening** | P1 | Production refuses to boot with default `JWT_SECRET`; HTTP security headers (`helmet`) enabled; auth endpoints rate-limited. |
| **FR-7** | **Open-Source Readiness** | P2 | GitHub Actions CI pipeline, `CONTRIBUTING.md`, `DEPLOYMENT.md`, `AGENT.md`, and complete `.env.example` templates. |

---

## 4. Non-Goals (Out of Scope for v2.0)

- Native iOS/Android mobile apps (responsive PWA/web first).
- Payment processing or paid delivery logistics (FoodLoop is a free community rescue network).
- Full migration from custom JWT to Supabase Auth (deferred to v3.0 to avoid unnecessary auth rewrite risk).
- Multi-tenant admin moderation portal (deferred to v2.5).

---

## 5. Success Metrics (KPIs)

| Metric | Target |
|---|---|
| **Smart Fill Completion Time** | Donor creates a listing in < 30 seconds |
| **Reservation Conflict Rate** | 0% over-claimed quantities under concurrent load |
| **Expiry Processing Latency** | Listings transition to `EXPIRED` within 1–5 minutes of deadline |
| **AI Endpoint Availability** | 99.9% successful responses (including graceful deterministic fallback) |
| **CI/CD Reliability** | 100% of PRs gated by automated TypeScript + Vitest checks |
| **Cold Start API Latency (P95)** | < 1.5s on Vercel Serverless + Supabase Pooler |

---

## 6. Release Roadmap

- **v2.0 (Current Sprint):** Vercel + Supabase serverless migration, Supabase Realtime Broadcast, DB-backed cron reminders, rate limiting, CI/CD, full docs.
- **v2.1 (Next):** Donor/NGO profile editing, email/WhatsApp webhook notifications, PWA installability (`manifest.json` + service worker), PostGIS geo-queries.
- **v3.0 (Future):** Volunteer courier matching, multi-city hubs, verified NGO badges, food-waste CO2e emissions calculator.
