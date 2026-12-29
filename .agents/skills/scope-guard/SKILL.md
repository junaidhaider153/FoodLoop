---
name: scope-guard
description: "Anti-bloat guardrail: blocks payments, fleet/courier dispatch, general chat rooms, microservices, and premature AI/Redis additions during MVP."
---
# /scope-guard — MVP Scope & Anti-Bloat Check

Reject or defer to Post-MVP any PR introducing:
- Donor-to-NGO payment processing or marketplace checkout.
- Built-in logistics/fleet routing or live rider GPS tracking.
- General chat rooms, social feeds, or community forums.
- Microservices, Kafka, Kubernetes, or Redis in MVP (Phases 0–3).
- Any LLM/AI dependency enabled before Gate G3 (`configs/agent.yaml` must keep `enabled: false`).
- Photos, map view, camera scanner, dashboard or member invites before Gate G3 (P1).
- Multi-branch UI complexity or custom PDF generation before MVP CSV exports ship.
