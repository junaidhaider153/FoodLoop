# Independent Technical & Regulatory Research Verification — FoodLoop

**Research Snapshot:** 28 December 2026  
**Purpose:** Records verified late-2026 technology versions, Pakistan/Punjab legal findings, competitive landscape analysis, and primary source references backing every FoodLoop architectural decision.

---

## 1. Verified Technology Ecosystem (December 2026)

| Technology | Verified Status / Version (Dec 2026) | Impact on FoodLoop Design |
| :--- | :--- | :--- |
| **NestJS** | v12.x (`v12.7.6` released Dec 2026; requires Node `v20.19+` or `v22.12+`) | Pinned `.nvmrc` to Node `24` LTS (exceeds NestJS 12 Node `>=22.12` floor); NestJS 12 modular monolith with latest security patches. |
| **Next.js** | v16.x (`v16.5` Dec 2026; React 19, Turbopack, first-party `AGENTS.md` support) | Next.js 16 App Router powers `apps/web` with fast Turbopack builds and clean AI coding agent conventions. |
| **Drizzle ORM + PostGIS** | Native `geometry(Point, 4326)` supported; `extensionsFilters: ["postgis"]` prevents dropping PostGIS system tables; native `geography` customType still has `drizzle-kit` quoting friction | Adopted ADR-009 & ADR-017: enforce SRID 4326 in SQL before creating functional GiST index on `(public_location::geography)`. |
| **TypeScript AI Frameworks** | **Vercel AI SDK (`ai` + `@ai-sdk/mcp`)** and **Mastra** lead TypeScript agent orchestration | Selected Vercel AI SDK + MCP for Phase 4 (lean, Apache-2.0, provider-agnostic, native Zod structured outputs). Disabled in MVP. |
| **Supabase Cron & Pricing** | Supabase Cron labelled Beta; Free tier pauses after 7 days; Pro from ~$25/mo (Mumbai `ap-south-1`, Singapore `ap-southeast-1`) | Moved expiry & outbox sweeps into portable `apps/worker` (`FOR UPDATE SKIP LOCKED`) instead of beta Supabase Cron. |

---

## 2. Pakistan & Punjab Regulatory Findings

1. **Punjab Food Authority (Disposal of Excess Food) Regulations, 2019** (Notified 18 Feb 2022; Punjab Gazette Extraordinary 26 Apr 2022):
   - Statutory terminology: **"Food Operator"** = donating food business; **"Donor Organization"** = receiving non-profit welfare organization.
   - Eligible excess food must be fit for human consumption, stored under optimal conditions, with intact main packaging and legible expiry/ingredient/allergen labels.
   - **Category-Specific 15% Remaining Shelf-Life Rule:** Applies to finished bakery products, dough-based products, dairy products, sweets, and similar products under optimal storage.
   - Requires recipient non-profits to be licensed by PFA and food operators to maintain disposal records (Schedules I & II).
2. **Punjab Charities Act, 2018 (Punjab Charity Commission — PCC):**
   - Collecting or soliciting donations in Punjab without PCC registration is unlawful, even for organizations registered under the Societies Act 1860 or Trusts Act.
   - PCC certificates feature verifiable QR codes and portal lookup (`charitycommission.punjab.gov.pk`). FoodLoop explicitly stores `pcc_registration_number` separately from `pfa_license_number`.
3. **Anti-Terrorism Act, 1997 (NACTA Proscribed Organizations):**
   - Facilitating donations to proscribed entities carries severe criminal liability. Admin verification requires an explicit, audited `nactaProscribedListChecked` confirmation prior to approval.
4. **Data Protection Posture (PECA vs. Draft PDPB):**
   - As of December 2026, Pakistan's **Personal Data Protection Bill (PDPB, 2023)** remains a draft bill and is **not enacted law**. The **Prevention of Electronic Crimes Act (PECA) 2016** (amended 2025) is in force and penalizes unauthorized disclosure/misuse of identity information. FoodLoop therefore minimizes representative ID collection, audits admin downloads, and auto-schedules document purging (`purge_after_at`).

---

## 3. Competitive & Open-Source Landscape

| Initiative | Model / Region | Open Source? | Differentiation Opportunity for FoodLoop |
| :--- | :--- | :---: | :--- |
| **Karrot** (Codeberg) | Grassroots volunteer pickup groups (Europe/Global) | Yes (AGPL/MIT) | Volunteer activity scheduling rather than B2B commercial partial-inventory concurrency & regulatory Schedule I/II exports. |
| **Feeding America MealConnect** | Enterprise food banks (USA) | No | Proprietary Azure logistics tied to US food-bank network. |
| **Too Good To Go / Olio** | B2C discounted surplus / P2P sharing | No | Monetary B2C marketplace or consumer sharing; not charitable B2B-to-NGO compliance infrastructure. |
| **Rizq / Robin Hood Army** | Direct food bank / volunteer chapters (Pakistan) | No | Operational charities coordinating via manual/WhatsApp workflows; potential **users/partners** of FoodLoop infrastructure rather than software competitors. |

---

## 4. Primary References

- [R01] Punjab Food Authority (Disposal of Excess Food) Regulations, 2019 (Punjab Gazette, 26 April 2022): `https://pfa.gop.pk/wp-content/uploads/2023/05/Punjab-Food-Authority-Dispsal-of-Excess-Food-Regulations-2019.pdf`
- [R02] Punjab Charity Commission (Punjab Charities Act, 2018): `https://charitycommission.punjab.gov.pk/`
- [R03] WHO Five Keys to Safer Food Manual: `https://www.who.int/publications/i/item/9789241594639`
- [R04] NestJS Releases & Version Compatibility: `https://docs.nestjs.com/faq/versions` | `https://github.com/nestjs/nest/releases`
- [R05] Next.js 16 Releases & Blog: `https://nextjs.org/blog`
- [R06] PostgreSQL 16 Explicit Locking & Transactions: `https://www.postgresql.org/docs/current/explicit-locking.html`
- [R07] PostGIS `ST_DWithin` Documentation: `https://postgis.net/docs/ST_DWithin.html`
- [R08] Drizzle ORM PostGIS & `extensionsFilters`: `https://orm.drizzle.team/docs/drizzle-config-file#extensionsfilters`
- [R09] OWASP API Security Top 10 (2023) & File Upload Cheat Sheet: `https://owasp.org/API-Security/editions/2023/en/0x11-t10/`
- [R10] OpenStreetMap Tile & Nominatim Usage Policies: `https://operations.osmfoundation.org/policies/tiles/` | `https://operations.osmfoundation.org/policies/nominatim/`
- [R11] Vercel AI SDK & MCP Documentation: `https://ai-sdk.dev/`
- [R12] FAO Food Loss Measurement & UNEP Food Waste Index Report 2024: `https://wedocs.unep.org/handle/20.500.11822/45230`

---

## 5. Verification pass, 29 December 2026 (v1.4)

| Finding | Source | Effect |
| :--- | :--- | :--- |
| MinIO community repository archived 25 April 2026; images reported removed from Docker Hub | `https://github.com/minio/minio` | ADR-019 |
| SeaweedFS 4.55: bucket creation, upload, signed URL, expiry and anonymous denial tested locally with the release binary (Docker image not tested) | local test | ADR-019 |
| Antigravity: 24,000-byte rule file limit, 20,000-token always-on budget, flat rules folder | `https://antigravity.google/docs/rules.md` | checker, guide |
| 2019 Regulations: 15% remaining shelf life; receiving organisations need a PFA licence (free on application); quarterly Schedule I and II reports | `http://fscpdpunjab.gop.pk/static/acts/pfa.pdf` (search excerpts; full section not reviewed) | export range, V0.2 |
| Resend free plan: 100 emails/day | `https://resend.com/docs/knowledge-base/resend-email-quota` | ADR-023 |
| `drizzle-orm` < 0.45.2: high-severity SQL injection advisory | GHSA-gpj5-g38j-94v9 (`pnpm audit`) | upgraded |
| Current npm majors: TypeScript 7, pnpm 12, Vitest 5; NestJS 12.7.6 and Next.js 16.5 are current | npm registry | stay pinned |

Not re-verified in this pass: Punjab Charities Act details, NACTA and PECA statements, hosting prices, competitor table.

