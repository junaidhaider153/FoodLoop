#!/usr/bin/env bash
set -euo pipefail

# FoodLoop Nightly PostgreSQL + PostGIS Encrypted Backup (T3.7, docs/DEPLOYMENT.md §5)
# Requires: PG_CONTAINER (default foodloop-postgres) or DATABASE_URL, BACKUP_DIR, optional BACKUP_GPG_RECIPIENT & R2_BACKUP_BUCKET

BACKUP_DIR="${BACKUP_DIR:-/var/backups/foodloop}"
PG_CONTAINER="${PG_CONTAINER:-foodloop-postgres}"
PG_USER="${POSTGRES_USER:-foodloop}"
PG_DB="${POSTGRES_DB:-foodloop}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_BASE="${BACKUP_DIR}/foodloop_${TIMESTAMP}.dump"

mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

echo "[backup] Starting pg_dump (custom format) at ${TIMESTAMP}..."
if [[ -n "${DATABASE_URL:-}" ]]; then
  pg_dump --format=custom --no-owner --no-privileges --file="${OUT_BASE}" "${DATABASE_URL}"
else
  docker exec "${PG_CONTAINER}" pg_dump -U "${PG_USER}" -d "${PG_DB}" --format=custom --no-owner --no-privileges > "${OUT_BASE}"
fi

sha256sum "${OUT_BASE}" > "${OUT_BASE}.sha256"

TARGET_FILE="${OUT_BASE}"
if [[ -n "${BACKUP_GPG_RECIPIENT:-}" ]]; then
  gpg --batch --yes --encrypt --recipient "${BACKUP_GPG_RECIPIENT}" --output "${OUT_BASE}.gpg" "${OUT_BASE}"
  shred -u "${OUT_BASE}" || rm -f "${OUT_BASE}"
  TARGET_FILE="${OUT_BASE}.gpg"
  sha256sum "${TARGET_FILE}" > "${TARGET_FILE}.sha256"
fi

if [[ -n "${R2_BACKUP_BUCKET:-}" && -n "${R2_ENDPOINT_URL:-}" ]]; then
  echo "[backup] Uploading ${TARGET_FILE} to s3://${R2_BACKUP_BUCKET}/daily/..."
  aws --endpoint-url "${R2_ENDPOINT_URL}" s3 cp "${TARGET_FILE}" "s3://${R2_BACKUP_BUCKET}/daily/$(basename "${TARGET_FILE}")"
  aws --endpoint-url "${R2_ENDPOINT_URL}" s3 cp "${TARGET_FILE}.sha256" "s3://${R2_BACKUP_BUCKET}/daily/$(basename "${TARGET_FILE}").sha256"
fi

echo "[backup] Pruning local backups older than ${RETENTION_DAYS} days..."
find "${BACKUP_DIR}" -maxdepth 1 -type f \( -name "foodloop_*.dump*" \) -mtime "+${RETENTION_DAYS}" -delete

if [[ -n "${BACKUP_HEARTBEAT_URL:-}" ]]; then
  curl -fsS --max-time 10 "${BACKUP_HEARTBEAT_URL}" >/dev/null || echo "[backup] Warning: heartbeat ping failed"
fi

echo "[backup] Completed successfully: ${TARGET_FILE}"
