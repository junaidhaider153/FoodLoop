# Risks, Assumptions & Validation — FoodLoop

**Document Version:** 1.5 | **Date:** 2026-12-29

The largest risks are about people and operations, not code. Check them while Phase 0 is being built.

## 1. Assumptions to test (ticket V0.1)

| Assumption | Why it matters | How to test | If false |
| :--- | :--- | :--- | :--- |
| Pilot NGOs hold both PCC registration and a PFA licence | Both are required before approval | Ask each NGO for the numbers | Help them apply (the 2019 regulations allow a free licence for receiving organisations) before pilot |
| Donors will use a web app at closing time | Core flow | Watch one donor try a paper mock of the form | Simplify further; consider a WhatsApp entry point later |
| Kitchen staff can use an English UI | Adoption | Show the screens | Move Urdu (T4.4, catalogue only) into Phase 2 |
| NGOs can reach a donor within the window | Completion rate | Note distances and vehicle availability | Smaller radius, longer windows, fewer categories |
| Web Push reaches NGO phones reliably | Late-night alerts | Test on their actual devices | Add SMS/WhatsApp adapter, budget for it |

## 2. Risk register

| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| Empty marketplace (too few donors or NGOs nearby) | Pilot fails | Start in one city area with named partners, not all of Punjab |
| Food-safety incident after a FoodLoop pickup | Harm, legal, reputation | Donor attestation, 15% rule, clear disclaimers, suspension that takes effect at once, incident contact; legal review before pilot |
| Donor hands food over without entering the PIN | Recorded as a no-show; impact undercounted | Handover screen prompt, reminder to the donor before the deadline, watch the no-show rate |
| You are the only admin | Verification and disputes stall | Publish a response time (for example 1 business day); admin email on new submissions and disputes |
| Admin impersonation or account takeover | Fake NGO approved | Strong admin password, no public admin creation, audit log review; add TOTP before wider launch |
| Single VM failure | Downtime, up to 24 h data loss with nightly dumps | Off-site backups, restore drill; move to a managed database if the pilot cannot accept it |
| Dependency or vendor disappears (as MinIO community images did) | Broken setup | Pin versions, S3 API only, monthly `pnpm audit` |
| Legal reading is wrong (PFA, PCC, NACTA, privacy) | Non-compliance | These documents are engineering notes, not legal advice; get counsel |

## 3. Pilot success (measured, proposed targets to revise after V0.1)
- Listings that end with at least one completed collection.
- Accepted reservations that reach `COMPLETED`.
- Median minutes from publish to first reservation.
- Zero inventory invariant violations (this one is not negotiable).

Stop and rethink if after four weeks of the pilot most listings expire unreserved: find out why before adding features.

## 4. Open questions for you
1. Which city and neighbourhood is the pilot?
2. Who reviews disputes when you are unavailable?
3. Which domain and support email will be used (needed for email DNS records)?
