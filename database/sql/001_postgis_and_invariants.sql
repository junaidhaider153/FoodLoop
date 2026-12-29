-- FoodLoop PostGIS Extension, SRID 4326 Enforcement, Functional Spatial Indexes & Supplementary Invariants
-- Executed by `pnpm db:setup` (`node scripts/init_db.mjs` before and after `drizzle-kit migrate`).
-- Idempotent: safe to re-run.

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Enforce SRID 4326 FIRST (before creating any expression indexes on these columns).
--    drizzle-kit emits geometry(point) without an SRID; PostGIS then assigns 4326 to values inserted with no SRID.
DO $$
DECLARE col text;
BEGIN
  FOREACH col IN ARRAY ARRAY['location','public_location'] LOOP
    IF EXISTS (
      SELECT 1 FROM geometry_columns
      WHERE f_table_schema = 'public'
        AND f_table_name = 'organization_locations'
        AND f_geometry_column = col
        AND srid = 0
    ) THEN
      EXECUTE format(
        'ALTER TABLE organization_locations ALTER COLUMN %I TYPE geometry(Point,4326) USING ST_SetSRID(%I,4326)',
        col, col
      );
    END IF;
  END LOOP;
END $$;

-- 2. Functional GiST indexes on geography cast AFTER SRID 4326 is enforced (ADR-009, ADR-017).
--    Public discovery MUST query ONLY public_location::geography via ST_DWithin.
DO $$
BEGIN
  IF to_regclass('public.organization_locations') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS org_locations_public_geog_idx
      ON organization_locations
      USING GIST ((public_location::geography));

    CREATE INDEX IF NOT EXISTS org_locations_geog_gist_idx
      ON organization_locations
      USING GIST ((location::geography));
  END IF;

  IF to_regclass('public.collection_tokens') IS NOT NULL THEN
    CREATE UNIQUE INDEX IF NOT EXISTS collection_tokens_one_active_idx
      ON collection_tokens (reservation_id)
      WHERE used_at IS NULL AND revoked_at IS NULL;
  END IF;
END $$;

-- 3. Partial indexes for hot active discovery, expiry sweep & outbox queries
DO $$
BEGIN
  IF to_regclass('public.donations') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS donations_active_published_idx
      ON donations (collection_deadline, food_expiry_at)
      WHERE status = 'PUBLISHED' AND committed_quantity < total_quantity;
  END IF;

  IF to_regclass('public.reservations') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS reservations_pending_holds_idx
      ON reservations (hold_expires_at)
      WHERE status = 'REQUESTED' AND allocation_released = false;
  END IF;

  IF to_regclass('public.notification_outbox') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS outbox_claimable_idx
      ON notification_outbox (next_attempt_at)
      WHERE status IN ('PENDING', 'FAILED_RETRY');
  END IF;
END $$;

-- 4. Append-only protection trigger for audit_logs and collection_events
CREATE OR REPLACE FUNCTION foodloop_prevent_mutation()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Table % is append-only; UPDATE and DELETE are forbidden.', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

DO $$
BEGIN
  IF to_regclass('public.audit_logs') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_audit_logs_append_only ON audit_logs;
    CREATE TRIGGER trg_audit_logs_append_only
      BEFORE UPDATE OR DELETE ON audit_logs
      FOR EACH ROW EXECUTE FUNCTION foodloop_prevent_mutation();
  END IF;

  IF to_regclass('public.collection_events') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_collection_events_append_only ON collection_events;
    CREATE TRIGGER trg_collection_events_append_only
      BEFORE UPDATE OR DELETE ON collection_events
      FOR EACH ROW EXECUTE FUNCTION foodloop_prevent_mutation();
  END IF;
END $$;
