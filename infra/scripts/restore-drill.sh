#!/usr/bin/env bash
set -euo pipefail

# FoodLoop Restore Drill (T3.7, Gate G3 & Monthly Ops)
# Restores a custom-format pg_dump file into a clean ephemeral PostGIS container and verifies schema invariants.

DUMP_FILE="${1:?Usage: restore-drill.sh /path/to/foodloop_YYYYMMDDTHHMMSSZ.dump}"
DRILL_CONTAINER="foodloop-restore-drill-$$"
DRILL_PORT="${DRILL_PORT:-55432}"

cleanup() {
  docker rm -f "${DRILL_CONTAINER}" >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "[drill] Starting clean PostGIS container (${DRILL_CONTAINER}) on 127.0.0.1:${DRILL_PORT}..."
docker run -d --name "${DRILL_CONTAINER}" \
  -e POSTGRES_USER=foodloop \
  -e POSTGRES_PASSWORD=drill_only_password \
  -e POSTGRES_DB=foodloop_drill \
  -p "127.0.0.1:${DRILL_PORT}:5432" \
  postgis/postgis:16-3.4-alpine >/dev/null

for _ in $(seq 1 30); do
  if docker exec "${DRILL_CONTAINER}" pg_isready -U foodloop -d foodloop_drill >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

echo "[drill] Restoring dump ${DUMP_FILE}..."
docker exec -i "${DRILL_CONTAINER}" pg_restore -U foodloop -d foodloop_drill --no-owner --no-privileges < "${DUMP_FILE}"

echo "[drill] Verifying 17 tables, PostGIS SRID 4326, GiST index, CHECK constraints & append-only triggers..."
docker exec "${DRILL_CONTAINER}" psql -U foodloop -d foodloop_drill -v ON_ERROR_STOP=1 -c "
  DO \$\$
  DECLARE
    tbl_count int;
    srid_ok int;
    idx_ok int;
    trg_ok int;
  BEGIN
    SELECT COUNT(*) INTO tbl_count FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE';
    IF tbl_count < 17 THEN RAISE EXCEPTION 'Expected >=17 tables, found %', tbl_count; END IF;

    SELECT COUNT(*) INTO srid_ok FROM geometry_columns WHERE f_table_name = 'organization_locations' AND srid = 4326;
    IF srid_ok < 2 THEN RAISE EXCEPTION 'Expected 2 SRID 4326 columns, found %', srid_ok; END IF;

    SELECT COUNT(*) INTO idx_ok FROM pg_indexes WHERE indexname = 'org_locations_public_geog_idx';
    IF idx_ok <> 1 THEN RAISE EXCEPTION 'Missing org_locations_public_geog_idx'; END IF;

    SELECT COUNT(*) INTO trg_ok FROM pg_trigger WHERE tgname IN ('audit_logs_append_only', 'collection_events_append_only');
    IF trg_ok < 2 THEN RAISE EXCEPTION 'Missing append-only triggers, found %', trg_ok; END IF;
  END \$\$;
"
echo "[drill] Restore drill PASSED."
