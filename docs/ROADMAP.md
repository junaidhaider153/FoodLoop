# Development Roadmap — FoodLoop (Solo)

**Document Version:** 1.4 | **Date:** 2026-12-29 | **Team:** 1 developer. A gate, not a date, ends each phase.

| Order | Phase | Scope | Exit gate | Rough focused days |
| :---: | :--- | :--- | :--- | :---: |
| alongside | V: Validate | Donor and NGO interviews, legal questions | Pilot partners named | 2-4 |
| 1 | 0: Prove concurrency | Scaffold, test setup, reservation engine, race tests | G0 | 6-9 |
| 2 | 1: Core | Auth, organisations, admin approval, listings, reservations, expiry, **first deploy** | G1: flow on a real phone over HTTPS | 18-26 |
| 3 | 2: Rescue | Discovery list, pickup pass, two-party handover, notifications | G2: full browser rescue in CI | 10-15 |
| 4 | 3: Pilot-ready | Disputes, export, security and load tests, backups, retention | G3: restore drill and security matrix pass | 8-12 |
| later | P1 backlog | Photos, map, camera scanner, dashboard, invites | User demand | — |
| later | 4: AI assistant | Draft extraction, evaluated | G4: identical behaviour with AI off | after pilot |

Day ranges are planning guesses for one person with an AI assistant, not measurements. Re-estimate after Gate G0.

## If time runs short, cut in this order
1. Load test (T3.6) down to a single scripted spike.
2. Web Push (keep in-app + email) — only if pilot NGOs will watch email.
3. Donor auto-accept.

Never cut: concurrency tests, authorisation tests, two-party handover, audit log, backup restore drill.

## Open-source release checklist (end of Phase 3)
README with screenshots and setup, LICENSE, a SECURITY contact that really receives mail (replace
`security@foodloop.local`), no secrets in git history, synthetic seed data only, issue templates, demo video.
