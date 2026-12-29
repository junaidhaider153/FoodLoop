# Security Policy — FoodLoop

## Threat Model Priorities (OWASP API Security Top 10)

FoodLoop protects sensitive organization verification documents (PFA licenses, Punjab Charity Commission certificates, representative IDs), private donor/shelter locations, and high-integrity food inventory allocations.

1. **BOLA (API1:2023):** Every organization-scoped and resource-scoped endpoint validates JWT identity, active organization membership, verified organization status, and explicit resource ownership server-side.
2. **Broken Authentication (API2:2023):** Server-side JWT signature, issuer, audience, and expiry validation. When deployed with Supabase, PostgREST public access is locked down with deny-all RLS so clients cannot bypass NestJS state transitions.
3. **BOPLA / Mass Assignment (API3:2023):** Strict Zod DTO allowlists on every request body. Privileged fields (`verification_status`, `committed_quantity`, `collected_quantity`, `system_role`) are never accepted from client payloads.
4. **Unrestricted Resource Consumption (API4:2023):** Per-IP and per-user rate limits, bounded pagination (`maxPageSize: 50`), strict upload file-size caps, and `lock_timeout` / `statement_timeout` on database transactions.
5. **File Upload Safety:** Private verification documents are stored in non-public S3 buckets (uploaded through the API), validated by magic bytes (not browser `Content-Type`), stripped of EXIF GPS metadata (for food photos), and served only via short-lived signed URLs (<= 5 minutes) with admin access audit logs.
6. **Location Privacy:** Public discovery endpoints return coordinates snapped to a ~400m grid (`configs/geospatial.yaml`). Exact pickup coordinates and instructions are revealed ONLY after a reservation reaches `ACCEPTED` or `READY_FOR_PICKUP`.

## Reporting a Vulnerability

Do NOT open a public GitHub issue for security vulnerabilities. Email `security@foodloop.local` (or the repository maintainer listed in `CONTRIBUTING.md`) with reproduction steps. We target acknowledgment within 48 hours.
