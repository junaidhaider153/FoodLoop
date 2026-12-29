---
trigger: always_on
description: "Pakistan/Punjab PFA 2019 Regulations, Punjab Charity Commission (PCC), NACTA screening, and honest verification disclaimers (ADR-011)."
---
# Regulatory Compliance & Food Safety Rules

1. **Statutory Mapping (`pk-punjab`):** Keep UI labels as "Food Donor" and "Recipient Organization", and map to statutory PFA terms ("Food Operator" and "Donor Organization") in Schedule I/II exports.
2. **PFA 15% Shelf-Life Rule:** For `BAKERY_FINISHED`, `DOUGH_BASED`, `DAIRY_PRODUCTS`, and `SWEETS_CONFECTIONERY`, evaluate remaining shelf life using `evaluatePfaShelfLife()` in `@foodloop/contracts` and **block** publishing when the collection deadline leaves less than 15%.
3. **Organization Verification:** Admin approval MUST verify and audit PFA license, Punjab Charity Commission (PCC) registration (for Punjab NGOs), and an explicit `nactaProscribedListChecked: true` confirmation.
4. **No False Guarantees:** A "Verified" badge means administrative document review only—NEVER claim PFA endorsement or individual listing safety inspection.
5. **Unit Integrity:** Never sum incompatible units (`kg` + `portion`). Primary impact metrics count ONLY `collected_quantity` on `COMPLETED` reservations.
