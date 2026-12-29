---
name: audit-pfa-compliance
description: "Regulatory compliance audit guardrail for Punjab PFA 2019 Regulations, PCC verification, NACTA checks, and PECA data minimization."
---
# /audit-pfa-compliance — Regulatory & Food-Safety Audit

Inspect changed files and verify:
1. PFA Schedule I/II export uses statutory labels (`Food Operator`, `Donor Organization`), `Asia/Karachi` timestamps, and completed quantities separated by unit.
2. `evaluatePfaShelfLife()` runs against `collection_deadline` and **blocks** publishing when <15% shelf life remains for `BAKERY_FINISHED`, `DOUGH_BASED`, `DAIRY_PRODUCTS`, and `SWEETS_CONFECTIONERY` (ADR-018).
3. Admin approval enforces `nactaProscribedListChecked === true` and logs reviewer ID + timestamp in `audit_logs`.
4. No UI copy claims PFA endorsement, food-safety guarantee, or enacted Pakistan PDPB certification.
5. No AI component makes food-safety, edibility, or allergen-absence decisions.
