---
name: audit-concurrency-security
description: "Security and concurrency audit guardrail: verify locking, deadlock order, idempotency, BOLA/BOPLA, upload validation, and location fuzzing."
---
# /audit-concurrency-security — Concurrency & OWASP Security Audit

Inspect changed files and fail the audit if ANY of the following is violated:
1. Any quantity mutation outside a PostgreSQL transaction or breaking lock order (`organizations` on create -> `donations` -> `reservations`; expiry sweep must read candidate IDs unlocked first).
2. Any reservation create/accept query missing synchronous deadline checks against `statement_timestamp()`, accept of an expired hold, or missing current organisation-approval checks (suspension must take effect).
3. Any external network call (email, push, S3, HTTP) inside an open database transaction.
4. Any endpoint accepting privileged fields (`verificationStatus`, `systemRole`, `committedQuantity`) or missing org-membership/ownership checks (BOLA/BOPLA).
5. Any discovery query using private `location` instead of snapped `public_location`, or leaking exact street address prior to `ACCEPTED`.
6. Any `CANCEL` or `POST /pickup-pass` permitted after `donor_confirmed_handover_at IS NOT NULL`, or recipient confirming before donor.
7. Any raw QR token, PIN, JWT, or service-role key logged or stored unhashed.
