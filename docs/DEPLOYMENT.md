# Deployment, Hosting & Operations Guide — FoodLoop

**Document Version:** 1.4 | **Date:** 2026-12-29 | **Target:** Punjab pilot

## 1. Local development (no cloud accounts)

See `docs/MVP_FAST_TRACK.md`. Services from `docker-compose.yml`:
- PostgreSQL 16 + PostGIS 3.4: `localhost:5432`
- SeaweedFS S3 API: `localhost:8333` (buckets created on start; no anonymous access)
- Mailpit: SMTP `localhost:1025`, inbox `http://localhost:8025`

The compose file is for development only. Its default credentials must never reach a server.

## 2. Pilot topology (one VM, ADR-020)

```text
Internet -> Caddy (automatic TLS, :80/:443)
              |-- /api/*  -> api:4000
              |-- /*      -> web:3000
            worker (no inbound port)
            postgres (internal network only, volume on the VM)
Files: Cloudflare R2 (private)    Email: Resend/SES    Backups: R2, separate bucket and key
```

- One 4 GiB VM. Build images in GitHub Actions, push to GHCR, pull on the VM. Never run `next build` on the VM.
- `docker-compose.prod.yml` and Dockerfiles are written in T1.9 (not in this package yet).
- Schema changes run from a one-off `migrate` container built with dev dependencies (`drizzle-kit` is one): `pnpm db:setup`.
- Pick the region by measuring latency from the pilot city's mobile networks (for example Bangalore and Singapore) before committing.
- Managed Postgres is the alternative if you do not want to operate backups. If it is Supabase, enable RLS with no permissive policies on every `public` table.

## 3. Production settings checklist
- `NODE_ENV=production`, fresh 64-hex secrets, different from each other; API refuses to start with a `replace-with` value.
- Firewall: only 22 (key-only), 80, 443. Postgres is not published.
- Real tile provider URL; SPF, DKIM, DMARC on the email domain.
- Security headers and CORS limited to `WEB_ORIGIN`.
- Container log rotation; `restart: unless-stopped`.

## 4. Cost
Roughly the price of the VM plus a domain; storage and email can start on free tiers. Prices change: check vendor pages and PKR conversion before buying.
Resend's free plan allows 100 emails a day, which is why new-listing alerts do not use email (ADR-023).

## 5. Release, backup and restore
1. Release: `pg_dump` -> run migrate container -> pull new images -> `docker compose up -d` -> check `/api/v1/health/ready`.
2. Nightly encrypted `pg_dump` to a separate R2 bucket, 14 daily + 8 weekly copies; weekly copy of the document bucket.
3. Restore drill (Gate G3, then monthly): restore into a clean PostGIS container; check row counts, indexes, triggers, and a document checksum.
4. Rollback: previous image tag. Migrations are forward-only, so make them backward-compatible.

## 6. Monitoring
External uptime check on `/api/v1/health/ready`; `WORKER_HEARTBEAT_URL` dead-man's switch (alerts if sweeps stop); daily look at `DEAD_LETTER` outbox rows and open disputes.
