---
trigger: always_on
description: "Location fuzzing, private verification documents, PECA data minimization, and Phase 4 AI boundaries (ADR-010, ADR-012)."
---
# Privacy, Security & AI Boundaries

1. **Location Privacy (ADR-010):** `GET /donations/nearby` MUST return fuzzed coordinates (`fuzzPublicCoordinate`, ~400m grid) and omit exact street addresses until a reservation reaches `ACCEPTED` or `READY_FOR_PICKUP`. Never publicly expose NGO shelter addresses.
2. **Private Documents & PECA Minimization:** Store licenses and IDs in `S3_BUCKET_PRIVATE_DOCS` only. Serve via <=5-minute signed URLs and write an `audit_logs` entry on every admin download. Never claim Pakistan's draft PDPB is enacted law.
3. **Delegated Pickup Tokens:** Store QR tokens and 6-digit PINs ONLY as HMAC-SHA256 hashes in `collection_tokens`. Never embed PII (phones, addresses) inside QR payloads.
4. **Phase 4 AI Gate (ADR-012):** `configs/agent.yaml` MUST keep `enabled: false` through Phases 0–3. Zero LLM calls in MVP. Even in Phase 4, AI NEVER certifies food safety, edibility, or allergen absence; all writes require explicit human confirmation.
