# System Architecture Overview — FoodLoop

**Document Version:** 1.4 | **Date:** 2026-12-29

> MVP ships `local_jwt` only (ADR-015). Local storage is SeaweedFS (ADR-019). Pilot runs on one VM (ADR-020).

---

## 1. High-Level Topology

```text
                     +------------------------------------------+
                     |       Users (Mobile / Desktop Web)       |
                     |  Food Donors | Recipient NGOs | Admins   |
                     +--------------------+---------------------+
                                          | HTTPS (TLS 1.3)
                                          v
                     +------------------------------------------+
                     |         Caddy Reverse Proxy / TLS        |
                     +------+----------------------------+------+
                            |                            |
                            v                            v
           +-------------------------+     +-----------------------------+
           |   apps/web (Next.js 16) |     |   apps/api (NestJS 12)      |
           |  App Router | Tailwind  |---->|   Modular Monolith /api/v1  |
           |  PWA WebPush            |     |  Auth | Org | Donations |   |
           +-------------------------+     |  Reservations | Handover    |
                                           +---+----------+-----------+--+
                                               |          |           |
                          Drizzle + Raw SQL    |          | S3 Port   | Auth Port
                          (FOR UPDATE, PostGIS)|          |           |
                                               v          v           v
           +-----------------------------+   +--------------+   +------------+
           |  PostgreSQL 16 + PostGIS 3.4|   | S3 storage   |   | local_jwt  |
           |  ACID Locks | CHECK Rules   |   | SeaweedFS /  |   | (in API)   |
           |  GiST Index | Outbox | Audit|   | R2 / S3      |   +------------+
           +--------------+--------------+   +--------------+
                          ^
                          | FOR UPDATE SKIP LOCKED (5s Outbox / 60s Expiry)
                          |
           +--------------+--------------+
           |   apps/worker (Node/NestJS) |
           |  Outbox Dispatcher + Expiry |
           +-------+--------------+------+
                   |              |
                   v              v
           +------------+  +--------------+
           | SMTP/Resend|  | W3C Web Push |
           | (Mailpit)  |  | (VAPID)      |
           +------------+  +--------------+
```

---

## 2. Hexagonal Adapter Ports (Open-Source Portability)

To keep FoodLoop 100% self-hostable via `docker compose up -d` while allowing zero-ops managed services in production, external infrastructure sits behind three narrow NestJS DI ports:

| Port Interface | Local Zero-Cloud Adapter | Production Cloud Adapter(s) |
| :--- | :--- | :--- |
| `AuthProvider` | `LocalJwtAuthAdapter` (Argon2id + HS256/RS256 JWT in `user_profiles`) | `SupabaseJwksAuthAdapter` (verifies Supabase Auth JWT via JWKS; PostgREST locked down via deny-all RLS) |
| `StorageProvider` | `S3StorageAdapter` pointed at local **SeaweedFS** (`S3_FORCE_PATH_STYLE=true`) | Same `S3StorageAdapter` pointed at **Cloudflare R2** or **AWS S3** |
| `NotificationChannel` | `InAppDbAdapter` + `SmtpEmailAdapter` (**Mailpit**) + `WebPushAdapter` | `InAppDbAdapter` + `ResendEmailAdapter` / `SesEmailAdapter` + `WebPushAdapter` (+ Phase 4 `WhatsAppAdapter`) |

---

## 3. Trust Boundaries

1. **Browser -> API:** Every client payload, query parameter, hidden button, and ID is untrusted. Zod DTOs + server-side guards validate all inputs.
2. **API -> PostgreSQL:** Least-privilege DB role; parameterized SQL only; DB `CHECK` constraints and append-only triggers act as final defense-in-depth.
3. **Storage -> Application:** Uploaded files are untrusted until server-side magic-byte validation completes; food images are re-encoded via `sharp` to strip EXIF GPS; private docs never receive public URLs.
4. **Worker -> External Providers:** All external network I/O is isolated outside DB transactions with timeouts, idempotency keys, exponential backoff, and dead-letter tracking.
