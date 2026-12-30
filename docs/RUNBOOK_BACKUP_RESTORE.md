# Backup, Restore Drill & Production Hardening Runbook — FoodLoop v1.5 (Ticket T3.7)

## 1. Nightly Off-Site Backups
Schedule [`infra/scripts/backup-postgres.sh`](../infra/scripts/backup-postgres.sh) via root cron on the pilot VM at `02:00 PKT` (`21:00 UTC`):

```cron
0 21 * * * BACKUP_GPG_RECIPIENT=ops@foodloop.pk R2_BACKUP_BUCKET=foodloop-backups R2_ENDPOINT_URL=https://<account>.r2.cloudflarestorage.com BACKUP_HEARTBEAT_URL=https://hc-ping.com/<uuid> /opt/foodloop/infra/scripts/backup-postgres.sh >> /var/log/foodloop/backup.log 2>&1
```

- **Format:** Custom-format `pg_dump --format=custom --no-owner --no-privileges` + SHA-256 checksum + optional GPG encryption.
- **Retention:** 14 daily local copies + off-site Cloudflare R2 bucket lifecycle (14 daily + 8 weekly).
- **Object Storage Backup:** Weekly `rclone sync` or R2 replication of `S3_BUCKET_PRIVATE_DOCS` to the separate backup bucket.

---

## 2. Firewall, Log Rotation & Alerting
1. **Firewall:** Run [`infra/firewall/ufw-baseline.sh`](../infra/firewall/ufw-baseline.sh) after verifying SSH key-only login. Only ports `22`, `80`, and `443` are exposed; PostgreSQL (`5432`) remains internal-only.
2. **Log Rotation:** Apply [`infra/logging/docker-logrotate.conf`](../infra/logging/docker-logrotate.conf) to `/etc/docker/daemon.json` (`max-size: 20m`, `max-file: 5`) and `/etc/logrotate.d/foodloop`.
3. **Monitoring & Alerts:**
   - External HTTPS probe every 60s on `GET https://<domain>/api/v1/health/ready` (checks DB connectivity).
   - Dead-man's switch on `WORKER_HEARTBEAT_URL` (alert if no sweep ping for >5 minutes).
   - Daily ops check on `notification_outbox WHERE status = 'DEAD_LETTER'` and open `DISPUTED` reservations.

---

## 3. Restore Drill Procedure (Gate G3 & Monthly)
- **Linux / Docker VM:** Run `infra/scripts/restore-drill.sh /var/backups/foodloop/foodloop_<ts>.dump`.
- **Local PostgreSQL Host:** Run `pnpm run db:restore-drill` (`infra/scripts/verify-restore.mjs`, guarded by `assertLocalDatabaseUrl`; prefers `PG_BIN` or `C:\Program Files\PostgreSQL\16\bin` on Windows to avoid major-version `pg_dump` mismatches).

### Gate G3 Live Restore Drill Verification (`2026-12-30`)
- **Command:** `pnpm run db:restore-drill` (Exit code `0`)
- **Binaries:** `C:\Program Files\PostgreSQL\16\bin\pg_dump.exe` & `pg_restore.exe` (PostgreSQL `16.16` + PostGIS `3.5.3`)
- **Dump Size:** `65,094 bytes` (`sha256: 45d121dd240036611aa2c1dff011b11e12c331cf02762a24463be64f5a311c7b`)
- **Restored Target:** Clean temporary database `foodloop_restore_drill` (dropped automatically on completion)
- **Verified Invariants:**
  - `17 / 17` domain tables present with `17 / 17` exact row-count parity (`15` total rows including `7` Punjab `food_categories`, `2` `user_profiles`, `4` `auth_tokens`, `2` `audit_logs`)
  - PostGIS SRID `4326` verified on both `organization_locations.location` and `organization_locations.public_location`
  - Public spatial GiST index `org_locations_public_geog_idx` present
  - Inventory `CHECK` constraints (`donations_collected_lte_committed`, `donations_committed_lte_total`) present
  - Append-only triggers (`foodloop_prevent_mutation`) verified on `audit_logs` and `collection_events`
