# Lessons from the earlier prototype

A friend's React / Express / Prisma prototype proves the basic loop. Use it to learn, not to copy.
Before publishing any of its code, get the author's permission in writing and credit them.

| What went wrong there | Rule here | Test |
| :--- | :--- | :--- |
| Parallel cancels returned stock repeatedly (10-unit listing showed 34) | `allocation_released` flips once, under lock | T-08 |
| Collect and cancel both succeeded | State machine plus row locks | T-08 |
| Donor was sent the pickup code | Only the NGO receives the pass | T-13 |
| NGO could mark itself collected | Two-party confirmation | T-14 |
| Public realtime channels carried messages | No realtime channel in MVP; inbox is authenticated | T-11 style |
| Anyone registered as NGO and saw addresses | Verification plus redaction | T-02, T-17 |
| AI suggested how long food was safe | AI never sets times or safety | Phase 4 gate |
| Seed script could wipe production; tests could reuse its database | Seed and tests refuse non-local databases | add in T0.1 |

Worth borrowing as ideas: offline AI fallback, mobile layout, notification polling.
