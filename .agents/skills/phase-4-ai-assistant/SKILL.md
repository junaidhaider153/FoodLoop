---
name: phase-4-ai-assistant
description: "Post-MVP Phase 4 ONLY: Opt-in Bilingual (Urdu/Roman-Urdu/English) Listing Draft Extractor and Expiry-Risk Triage using Vercel AI SDK + read-only MCP tools."
---
# /phase-4-ai-assistant — Post-MVP Opt-In AI Assistant (T4.1–T4.4)

STOP if Phase 3 Gate G3 has not passed. Do NOT enable in MVP.
1. Verify `configs/agent.yaml` guardrails (`food_safety_certification: false`, `require_human_confirmation_before_write: true`, `all_mcp_tools_read_only: true`).
2. Build opt-in Bilingual Listing Draft Extractor (Urdu / Roman Urdu / English text -> Zod-validated `CreateDonationDraft` JSON). Never auto-publish; donor must review and click Publish.
3. Build deterministic + optional LLM Expiry-Risk Triage recommending wider NGO alerts for listings likely to expire unclaimed.
4. Add graceful fallback tests proving the platform operates 100% identically when the LLM provider is disabled or unreachable.
