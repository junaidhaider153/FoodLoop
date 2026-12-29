# Database Schema & Entity-Relationship Diagram — FoodLoop

**Document Version:** 1.4 | **Date:** 2026-12-29  
**Authoritative Source Files:** `database/drizzle/schema.ts` + `database/sql/001_postgis_and_invariants.sql`  
**Engine:** PostgreSQL 16 + PostGIS 3.4 | **ORM:** Drizzle ORM (`extensionsFilters: ["postgis"]`)

---

## 1. Entity-Relationship Diagram (Mermaid)

```mermaid
erDiagram
    user_profiles ||--o{ organization_members : "belongs_to"
    organizations ||--o{ organization_members : "has_member"
    organizations ||--o{ organization_locations : "has_branch"
    organizations ||--o{ verification_documents : "submits"
    organizations ||--o{ donations : "publishes_as_donor"
    organization_locations ||--o{ donations : "pickup_at"
    food_categories ||--o{ donations : "categorizes"
    donations ||--o{ donation_images : "has_photos"
    donations ||--o{ reservations : "allocated_to"
    organizations ||--o{ reservations : "reserves_as_ngo"
    reservations ||--o{ collection_tokens : "issues_pass"
    reservations ||--o{ collection_events : "records_history"
    user_profiles ||--o{ idempotency_keys : "scopes"
    user_profiles ||--o{ notifications : "receives_inbox"
    user_profiles ||--o{ notification_outbox : "dispatches_to"
    user_profiles ||--o{ push_subscriptions : "registers_pwa"
    user_profiles ||--o{ auth_tokens : "has"
    user_profiles ||--o{ audit_logs : "acts_in"
```

---

## 2. Core Table Specifications (17 Tables)

Added in v1.2: `auth_tokens` (hashed refresh, reset, verify tokens); `organization_locations.public_location`;
`reservations.donor_reported_quantity`; nullable response columns on `idempotency_keys`; one active token per reservation.
Removed: `donations.shelf_life_warning_acknowledged`.

| Table | Key Columns | Critical Constraints & Indexes |
| :--- | :--- | :--- |
| `user_profiles` | `id`, `auth_subject_id` (UNIQUE), `email` (UNIQUE), `password_hash`, `system_role`, `account_status`, `preferred_locale` | Password hash nullable when `AUTH_PROVIDER=supabase`. Never store organization ID here directly. |
| `organizations` | `id`, `type` (`FOOD_DONOR`\|`RECIPIENT_NGO`), `legal_name`, `display_name`, `region_pack_id`, `pfa_license_number`, `pcc_registration_number`, `secondary_registration_no`, `verification_status`, `nacta_checked_at`, `auto_accept_verified_ngos` | Index `(type, verification_status)`. Separate typed columns for PFA License and Punjab Charity Commission (PCC). |
| `organization_members` | `id`, `organization_id`, `user_id`, `org_role` (`ORG_ADMIN`\|`ORG_MEMBER`), `member_status` | Unique `(organization_id, user_id)`. Enables multi-org user membership. |
| `organization_locations` | `id`, `organization_id`, `city`, `area_public_label`, `exact_address`, `pickup_instructions`, `location geometry(Point, 4326)`, `public_location geometry(Point, 4326)` | SRID 4326 enforced before indexing in `001_postgis_and_invariants.sql`. Discovery queries ONLY `public_location::geography` (`org_locations_public_geog_idx`). |
| `verification_documents` | `id`, `organization_id`, `doc_type`, `private_object_key`, `detected_mime_type`, `sha256_checksum`, `status`, `expires_at`, `purge_after_at` | Private S3 bucket only. `purge_after_at` supports PECA data minimization. |
| `food_categories` | `id`, `display_name`, `requires_15pct_shelf_life_check`, `eligibility_notes` | Seeded in `002_seed_synthetic_punjab.sql`. |
| `donations` | `id`, `donor_organization_id`, `pickup_location_id`, `category_id`, `total_quantity`, `committed_quantity`, `collected_quantity` (`NUMERIC(12,3)`), `quantity_unit`, `storage_condition`, `allergens` (`JSONB`), `prepared_at`, `food_expiry_at`, `collection_deadline`, `status` | **CHECK invariants:** `total > 0`, `committed >= 0`, `collected >= 0`, `collected <= committed`, `committed <= total`, `collection_deadline <= food_expiry_at`, `prepared_at < food_expiry_at`. Partial index on active `PUBLISHED` listings. |
| `donation_images` | `id`, `donation_id`, `object_key`, `sort_order`, `detected_mime_type`, `exif_stripped` | `exif_stripped` records GPS removal via `sharp`. |
| `reservations` | `id`, `donation_id`, `recipient_organization_id`, `requested_by`, `requested_quantity`, `collected_quantity`, `donor_reported_quantity`, `quantity_unit`, `status`, `allocation_released`, `hold_expires_at`, `donor_confirmed_handover_at`, `recipient_confirmed_receipt_at`, `collector_name`, `collector_phone` | **CHECK:** `requested > 0`, `0 <= collected <= requested`. Partial index on `hold_expires_at WHERE status = 'REQUESTED' AND allocation_released = false`. |
| `idempotency_keys` | `id`, `key`, `actor_id`, `endpoint`, `request_hash`, `response_status` (nullable claim), `response_body` (nullable claim), `expires_at` | Unique `(key, actor_id, endpoint)`. Claimed via `INSERT ... ON CONFLICT DO NOTHING RETURNING id`; detects payload mismatch (`422`). |
| `collection_tokens` | `id`, `reservation_id`, `qr_token_hash` (UNIQUE), `fallback_pin_hash`, `collector_name`, `failed_pin_attempts`, `expires_at`, `used_at`, `revoked_at` | Stores ONLY HMAC-SHA256 hashes. Unique partial index `collection_tokens_one_active_idx` enforces <=1 active pass per reservation. |
| `collection_events` | `id`, `reservation_id`, `actor_id`, `event_type`, `from_status`, `to_status`, `observed_quantity`, `notes`, `evidence_object_key`, `happened_at` | **Append-only PostgreSQL trigger** (`trg_collection_events_append_only`) blocks `UPDATE` and `DELETE`. |
| `notifications` | `id`, `user_id`, `event_type`, `entity_type`, `entity_id`, `title`, `body`, `read_at`, `created_at` | Index `(user_id, created_at)`. Persistent in-app inbox. |
| `notification_outbox` | `id`, `event_key` (UNIQUE), `channel`, `recipient_user_id`, `payload`, `status`, `attempts`, `next_attempt_at`, `locked_until`, `last_error`, `delivered_at` | Partial index on `next_attempt_at WHERE status IN ('PENDING', 'FAILED_RETRY')`. Claimed via `FOR UPDATE SKIP LOCKED`. |
| `push_subscriptions` | `id`, `user_id`, `endpoint` (UNIQUE), `p256dh_key`, `auth_key`, `user_agent` | Stores W3C Web Push VAPID browser subscriptions. |
| `auth_tokens` | `id`, `user_id`, `purpose` (`REFRESH`\|`PASSWORD_RESET`\|`EMAIL_VERIFY`), `token_hash` (UNIQUE), `expires_at`, `used_at`, `revoked_at`, `created_at` | Stores single-use / rotatable hashed auth tokens for `local_jwt` sessions and account recovery. |
| `audit_logs` | `id`, `actor_id`, `organization_id`, `action`, `entity_type`, `entity_id`, `correlation_id`, `reason`, `before_summary`, `after_summary`, `happened_at` | **Append-only PostgreSQL trigger** (`trg_audit_logs_append_only`) blocks `UPDATE` and `DELETE`. |

---

## 3. Drizzle ORM + PostGIS Caveats (ADR-009)

1. **Why `geometry(Point, 4326)` instead of `geography` in `schema.ts`:** Drizzle-Kit natively supports `geometry(point)` (emitting SRID 0, which `001_postgis_and_invariants.sql` upgrades to SRID 4326 before indexing) whereas custom `geography` types cause quoting friction. Querying `ST_DWithin(public_location::geography, ...)` over `org_locations_public_geog_idx` gives clean migrations, metre-accurate distances, and ~400m anti-triangulation privacy (ADR-009, ADR-017).
2. **Preventing PostGIS System-Table Drift:** `drizzle.config.ts` sets `extensionsFilters: ["postgis"]` so `drizzle-kit` ignores `spatial_ref_sys` and PostGIS views.
3. **Timezones:** All timestamps use `TIMESTAMPTZ` stored in UTC; converted to `Asia/Karachi` (`PKT`) at UI presentation and PFA export boundaries.

## 4. Rules enforced by the application, not the schema (v1.4)
- Donor and recipient organisations must be `APPROVED` and unexpired at publish, discovery, reserve, accept and pass time.
- `notifications` is written inside business transactions; `notification_outbox` carries only email and push.
- `verification_documents.purge_after_at` is set by the retention rules in `configs/compliance_punjab.yaml` and acted on by T3.8.
- `donation_images` stays in the schema; photos ship after the pilot (T5.1).

No schema or migration change was made in v1.4.
