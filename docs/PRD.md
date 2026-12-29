# Product Requirements Document (PRD) — FoodLoop

**Product Name:** FoodLoop — Smart Food Waste Rescue & Donation Coordination Platform  
**Document Version:** 1.4 | **Date:** 2026-12-29 | **Status:** Development-Ready Baseline  
**Primary Geography:** Pakistan (initial operational & regulatory focus: Punjab — Faisalabad, Lahore, Rawalpindi)  
**Team:** 1 developer (personal open-source project)  
**Companion Docs:** `docs/TRD.md`, `docs/TDD.md`, `docs/SRS.md`, `docs/ROADMAP.md`, `docs/DEVELOPMENT_PLAN.md`, `docs/UI_SPEC.md`, `docs/AI_AGENT_ARCHITECTURE.md`, `docs/RISKS_AND_VALIDATION.md`

---

## 1. Executive Summary & Product Vision

Commercial food businesses across Pakistan—restaurants, bakeries, supermarkets, hotels, and marriage halls (marquees)—routinely dispose of edible surplus food at closing time or before remaining shelf-life limits, while verified welfare trusts, shelters, and NGOs struggle to discover nearby offers and coordinate pickups over fragmented WhatsApp groups and manual phone calls.

**FoodLoop** is an open-source, concurrency-safe, location-aware B2B-to-NGO surplus food coordination platform. Its success is measured strictly by **verified completed collections** reaching recipient organizations safely—never by raw registrations, listed quantities, or speculative environmental claims.

### Product Differentiator
Unlike informal volunteer chat networks (which lack inventory consistency and compliance trails) or B2C consumer surplus marketplaces (which handle monetary transactions), FoodLoop provides **open-source digital rescue infrastructure** combining:
1. **Partial-Inventory Concurrency:** Multiple verified NGOs can claim portions of a single bulk listing (e.g., 30 + 40 + 30 of 100 portions) simultaneously with zero over-allocation.
2. **45-Second Mobile Donor Flow:** Designed for busy kitchen managers and marquee supervisors at 11:30 PM on mobile browsers.
3. **Delegated Collection (QR + 6-Digit PIN):** NGO coordinators can send field volunteers or drivers without org app logins while preserving two-party handover confirmation.
4. **Built-In Pakistan / Punjab Regulatory Alignment (`pk-punjab`):** Statutory mapping for Punjab Food Authority (PFA) Excess Food Regulations (2019), Punjab Charity Commission (PCC) registration, and NACTA screening.

---

## 2. Target Stakeholders & Personas

| Stakeholder | Real-World Persona (Pakistan Context) | Core Goals | Pain Points Solved |
| :--- | :--- | :--- | :--- |
| **Food Donor (Business)** | Restaurant shift manager, bakery supervisor, supermarket manager, marquee catering head | Clear edible surplus in <45 seconds at closing time; avoid spam calls; maintain PFA disposal records | Manual calling, NGO no-shows, multiple groups showing up for the same food, missing records |
| **Recipient Organization (NGO)** | Welfare trust coordinator, shelter manager, food-drive volunteer lead | Discover verified nearby food by distance/deadline; reserve exact capacity; send a driver reliably | Blind WhatsApp coordination, food already gone on arrival, lack of pickup instructions |
| **Collection Agent / Driver** | NGO van driver, volunteer, or dispatched rider (no org login required) | Pick up exact reserved quantity smoothly at restaurant back door | Cannot log into NGO coordinator portal; dim kitchens break camera-only QR scanners |
| **Platform Administrator** | Pilot operations lead / compliance reviewer | Verify organizations (PFA + PCC + NACTA), resolve disputes, export regulatory reports | Fraudulent charities, unsafe/expired listings, unverified impact claims |
| **Regulatory Stakeholder** | Punjab Food Authority (PFA) / PCC compliance context | Traceable donation schedules and transparent operational boundaries | Informal disposal with zero audit trail |

---

## 3. Real-World Use Cases

### UC-01: Late-Night Marquee / Catering Bulk Rescue (High Urgency)
At 11:15 PM in Faisalabad, a marriage hall supervisor has 120 portions of untouched hot-held chicken biryani with a `collection_deadline` of 1:00 AM (`food_expiry_at` 2:30 AM). They open FoodLoop on a mobile browser, select their saved "Cooked Meals" template, enter `120 portions`, confirm allergens/storage, check the safety attestation, and publish in 35 seconds. Three verified NGOs within 10 km receive Web Push and in-app alerts and simultaneously request 40, 50, and 30 portions. PostgreSQL commits all 120 portions cleanly; a fourth NGO requesting 20 receives a deterministic conflict.

### UC-02: Bakery End-of-Day Shelf-Life Guardrail
A bakery manager lists 60 packs of buns (`BAKERY_FINISHED`). Upon entering `preparedAt` and `foodExpiryAt`, FoodLoop calculates remaining shelf life via `evaluatePfaShelfLife()`. Because the chosen `collection_deadline` leaves only 12% remaining shelf life (<15% PFA 2019 statutory minimum for finished bakery products), FoodLoop blocks publishing and shows the latest compliant pickup time (ADR-018).

### UC-03: Delegated Driver Pickup & Partial Handover Reconciliation
An NGO coordinator reserves 40 trays of bread and dispatches a driver who does not have a FoodLoop account. The coordinator generates a single-use **Pickup Pass** (QR code + 6-digit PIN) and forwards it to the driver. At pickup, kitchen lighting prevents QR scanning; the donor enters the 6-digit PIN, verifies the collector name, and hands over 32 trays (8 were damaged). Both parties confirm 32 trays collected. FoodLoop records `collected_quantity = 32`, releases the 8 uncollected trays back to available stock (since `collection_deadline > NOW()`), and logs the discrepancy cleanly.

---

## 4. Product Scope & Non-Negotiable Boundaries

### In Scope (MVP v1.0 — Phases 0–3)
- Responsive mobile-first web app (Next.js 16, English UI with `next-intl` ready for Urdu RTL).
- Unified identity & role-based access (`USER`, `ADMIN`, `SUPER_ADMIN`; org roles `ORG_ADMIN`, `ORG_MEMBER`).
- Manual admin organization verification with private document storage, PFA License, PCC Registration, and audited NACTA check.
- Structured donation listings with safety metadata, separate `food_expiry_at` and `collection_deadline`, and optional donor `auto_accept_verified_ngos`.
- PostGIS radius discovery with ~400m coordinate fuzzing before `ACCEPTED` (list view; map after pilot).
- Concurrency-safe full and partial reservations with dynamic hold ceiling (`MIN(15m, 25% of remaining window)`), max 3 pending holds per NGO, and idempotency keys.
- Delegated QR + 6-digit PIN two-party handover confirmation and dispute workflow.
- Transactional outbox notifications (In-App + Email + PWA Web Push) + 60-second expiry sweep worker.
- Completed-only impact analytics (strictly separated by unit) + `pk-punjab` PFA Schedule I/II CSV export for quarterly reporting.
- Immediate effect of suspension and verification expiry; resubmission after rejection.

### After the pilot starts (P1)
- Donation photos, Leaflet map, donor camera QR scanner, impact dashboard, organisation member invites.

### Explicitly Out of Scope (MVP v1.0 — Enforced by `/scope-guard`)
- Donor-to-NGO payments, tipping, or paid marketplace transactions.
- Built-in delivery fleet management, courier dispatch, or live driver GPS tracking.
- General chat rooms, social media feeds, or public beneficiary registries.
- AI food-safety inspection, freshness scoring, or allergen certification (permanently forbidden).
- Paid WhatsApp Business API / SMS gateways (post-MVP adapter plug-in), multi-branch UI management (schema supports it; UI uses primary branch in MVP), custom PDF report rendering (CSV first), Redis/Kubernetes/microservices.

---

## 5. Success Metrics (Measured Only — Zero Fabricated Claims)

| Metric | Definition | Why It Matters |
| :--- | :--- | :--- |
| **Inventory Integrity Rate** | `0` occurrences of `committed_quantity > total_quantity` or `collected_quantity > committed_quantity` | Core correctness proof |
| **Donor Time-to-Publish** | Median mobile elapsed time from opening New Listing to `PUBLISHED` (target: <45s in UAT) | Determines real-world donor retention |
| **Collection Completion Rate** | `COMPLETED reservations / ACCEPTED reservations` per cohort | Separates real rescue from ghost reservations |
| **Verified Rescued Volume** | Sum of `collected_quantity` on `COMPLETED` reservations, **grouped by unit** | Honest impact reporting |
| **Notification Outbox Delivery Rate** | `%` of outbox events delivered before `hold_expires_at` / `collection_deadline` | Measures operational reliability |

---

Before building Phase 1 UI, validate the assumptions in `docs/RISKS_AND_VALIDATION.md`; they also hold the pilot targets and stop conditions.

---

## 6. Legal & Operational Disclaimer Boundary

A FoodLoop "Verified" badge certifies ONLY that FoodLoop administrators reviewed submitted registration documents at onboarding time. It does **not** imply Punjab Food Authority endorsement, ongoing physical kitchen inspection, or per-listing food-safety certification. Donors retain statutory responsibility for food condition at handover; recipient organizations retain responsibility for transport hygiene and onward distribution.
