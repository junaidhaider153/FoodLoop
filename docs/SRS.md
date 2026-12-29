# Software Requirements Specification (SRS) — FoodLoop

**Document Version:** 1.5 | **Date:** 2026-12-29 | **Standard Alignment:** IEEE 830 / ISO 29148 lean format

---

## 1. Functional Requirements Matrix

| Req ID | Module | Specification | Acceptance Criteria | Priority |
| :--- | :--- | :--- | :--- | :---: |
| **FR-01** | Identity | Unified registration, login, token refresh, password reset, email verification via pluggable `AuthProvider` | `local_jwt` works offline in Docker (Supabase adapter deferred); suspended users get `403`; first admin created only by CLI | P0 |
| **FR-02** | Organizations | Create `FOOD_DONOR` or `RECIPIENT_NGO` profile with primary branch `organization_locations` and `organization_members` | Multi-org membership supported in DB; MVP UI manages primary branch + `ORG_ADMIN`/`ORG_MEMBER` | P0 |
| **FR-03** | Verification | Private upload of PFA license, PCC certificate, secondary reg; Admin review queue with PFA/PCC/NACTA checklist | Unverified orgs cannot publish or reserve (`403 ORG_NOT_VERIFIED`); approval requires `nactaProscribedListChecked: true` | P0 |
| **FR-04** | Donations | Create, edit draft, publish, withdraw listing with unit, storage, packaging, allergens, `preparedAt`, `foodExpiryAt`, `collectionDeadline`, photos | Mobile publish flow <= 45s; publish revalidates; photos are P1 (EXIF stripped); bakery, dough, dairy and sweets are blocked if pickup would fall inside the last 15% of shelf life | P0 |
| **FR-05** | Discovery | PostGIS radius search + filter by category, min quantity, sort by nearest/soonest/newest (Leaflet map P1) | Results exclude expired/sold-out; public coordinates snapped to ~400m; exact address redacted until `ACCEPTED` | P0 |
| **FR-06** | Reservations | Full and partial reservations with `SELECT ... FOR UPDATE`, `Idempotency-Key`, dynamic hold ceiling, max 3 pending holds and 5 open reservations/NGO | 50 parallel requests never exceed `total_quantity`; duplicate key returns original response; altered payload returns `422` | P0 |
| **FR-07** | Donor Decisions | Donor accepts or declines `REQUESTED` reservations; optional `autoAcceptVerifiedNgos` bypasses manual accept | Decline/cancel releases allocation exactly once (`allocation_released = true`) | P0 |
| **FR-08** | Handover | Single-use delegated Pickup Pass (`POST`, QR + 6-digit PIN; donor camera scanner P1), donor handover confirmation first, recipient receipt confirmation, partial reconciliation | Invalid/expired/reused token rejected (`403`); 5 failed PINs lock token; cancel/pass rotation blocked post-handover; 24h silent recipient moves to `DISPUTED` | P0 |
| **FR-09** | Disputes | After the donor confirms handover, either party can open a dispute with reason, observed quantity (evidence photo P1); admin resolves | Dispute freezes auto-completion; resolution appends immutable event without deleting history | P1 |
| **FR-10** | Auto-Expiry | Synchronous API deadline validation + 60-second worker expiring overdue holds and listings | Request 1s after `collection_deadline` returns `409 LISTING_EXPIRED` even if worker is stopped | P0 |
| **FR-11** | Notifications | Transactional outbox writing in-app inbox rows + dispatching Email and PWA Web Push asynchronously | Provider outage does not fail reservation commit; worker retries with exponential backoff up to 5 attempts | P0 |
| **FR-12** | Admin & Audit | Organization verification queue, suspension, listing moderation, append-only audit log viewer | `UPDATE`/`DELETE` on `audit_logs` rejected at PostgreSQL trigger level | P0 |
| **FR-13** | Analytics & Export | Completed-only impact dashboard grouped strictly by unit (dashboard P1) + `pk-punjab` PFA Schedule I/II CSV export with date range (P0) | `kg` and `portion` never summed together; export maps to statutory `Food Operator` / `Donor Organization` labels | P0 |
| **FR-15** | Trust lifecycle | Suspension and verification expiry take effect immediately; rejected orgs can resubmit | Suspended donor's listings disappear and open reservations are cancelled (T-26, T-27) | P0 |
| **FR-16** | Notification policy | New-listing alerts by in-app + push; email only for account and transaction events | Matches TDD §5.3 | P0 |
| **FR-17** | Retention | Purge verification documents when `purge_after_at` passes | Object deleted, row marked `PURGED`, audited | P0 |
| **FR-18** | Account erasure | An operator can anonymise a user on request | No personal data left outside append-only free text; history and totals intact (TDD §7) | P0 |
| **FR-14** | AI Assistant (Phase 4) | Strictly opt-in Urdu/Roman-Urdu/English draft extraction + expiry-risk triage | Disabled (`enabled: false`) in Phases 0–3; human confirmation mandatory; zero safety certifications | P2 |

---

## 2. Role & Permission Matrix

| Action | Unverified User | Verified Donor (`ORG_ADMIN`/`MEMBER`) | Verified NGO (`ORG_ADMIN`/`MEMBER`) | Platform `ADMIN` |
| :--- | :---: | :---: | :---: | :---: |
| Manage own profile & inbox | Yes | Yes | Yes | Yes |
| Submit org application & upload private docs | Yes | Yes (`ORG_ADMIN`) | Yes (`ORG_ADMIN`) | No |
| Publish / edit / withdraw own donations | No | Yes | No | Moderate only |
| Discover nearby donations (fuzzed pins) | No | Read-only (own) | Yes | Yes |
| Create / cancel own reservation | No | No | Yes | No |
| Accept / decline reservation on own listing | No | Yes | No | No |
| View exact pickup address & instructions | No | Own only | Only if `ACCEPTED` / `READY_FOR_PICKUP` | Yes (audited) |
| Generate delegated QR + PIN pass | No | No | Yes (own `ACCEPTED` res) | No |
| Scan QR / enter PIN & confirm handover | No | Yes (own listing) | Confirm receipt only | Resolve disputes |
| Review private docs & approve/suspend orgs | No | No | No | Yes (audited) |
| Export PFA Schedule I/II CSV | No | Own completed only | Own completed only | All (filtered) |

---

## 3. External Interface Requirements

- **Client-to-API:** HTTPS REST JSON at `/api/v1/*`, Bearer JWT authentication, OpenAPI 3.1 contract exported at `/api/docs-json`.
- **API-to-Storage:** S3-compatible API: uploads pass through the API, downloads use signed URLs (SeaweedFS locally, R2/S3 in prod).
- **Worker-to-Email:** SMTP (`Mailpit` locally) or HTTPS API (`Resend`/`Postmark`/`AWS SES`).
- **Worker-to-WebPush:** W3C Web Push Protocol with VAPID keys (`web-push` library).
- **Web-to-MapTiles:** Configurable tile style URL via `NEXT_PUBLIC_MAP_TILE_URL` (no hardcoded OSM public tile server).
