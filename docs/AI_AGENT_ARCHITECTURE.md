# AI Agent Architecture & Documentation — FoodLoop

**Document Version:** 1.1 | **Date:** 2026-12-28  
**Single Source of Truth Config:** `configs/agent.yaml`

This document defines **two strictly separated agent systems**:
1. **Part A — Post-MVP Runtime AI Assistants (`Phase 4`, Strictly Opt-In, Disabled in MVP):** TypeScript agents built on **Vercel AI SDK (`ai` + `@ai-sdk/mcp`, Apache-2.0)** for bilingual Urdu/Roman-Urdu/English listing draft extraction and expiry-risk outreach triage.
2. **Part B — Development-Time AI Coding Agent System (`Active Immediately`):** How Google Antigravity, Claude Code, and Cursor build FoodLoop safely using `AGENTS.md`, `.agents/rules/*.md`, and `.agents/skills/*/SKILL.md`.

---

## Part A: Post-MVP Runtime AI Assistants (Phase 4 Only)

### A.1 Non-Negotiable Safety, Regulatory & Reliability Guardrails
1. **Zero LLM Calls in MVP (Phases 0–3):** `configs/agent.yaml` enforces `post_mvp_ai_assistant.enabled: false`. Core listing, discovery, reservation, expiry, handover, and compliance workflows run 100% deterministically.
2. **Zero AI Food-Safety Certification (Permanent Rule):** FoodLoop AI NEVER evaluates food edibility, freshness from photos, temperature safety, or allergen absence. Visual AI cannot verify microbial safety or PFA compliance.
3. **Human-in-the-Loop Mandatory Confirmation:** AI can pre-fill a **draft JSON form** (`CreateDonationDraft`), NEVER directly publish a donation, approve an organization, or mutate a reservation.
4. **Read-Only MCP Tool Policy:** All Model Context Protocol tools exposed to the agent carry `readOnlyHint: true` and execute strictly within the authenticated caller's organization scope.
5. **Graceful Deterministic Fallback:** If `AI_PROVIDER_API_KEY` is unset, rate-limited, or timing out, the UI falls back silently to the standard 45-second manual form with zero user-facing disruption.
6. **PII Scrubbing:** Strip phone numbers, CNICs, exact street addresses, and personal names before sending any prompt to an external LLM provider.

### A.2 Framework Choice (Verified December 2026)
- **Primary Runtime SDK:** **Vercel AI SDK (`ai` + `@ai-sdk/mcp`)** — lightweight, Apache-2.0, provider-agnostic (Groq, Gemini, Claude, OpenAI, or self-hosted Ollama/vLLM via OpenAI-compatible adapter), native Zod structured output (`generateObject` / `Output.object`), and first-party MCP client support.
- **Alternative Considered:** **Mastra** (strong TypeScript agent framework with built-in workflows/evals) — useful if FoodLoop later evolves complex multi-day autonomous logistics workflows, but heavier than needed for Phase 4's bounded 2-feature assistant.

### A.3 Phase 4 Feature 1: Bilingual Listing Draft Extractor
- **Real Problem Solved:** At 11:30 PM, a Pakistani kitchen supervisor types or dictates Roman Urdu: *"50 plate chicken biryani, garam hai, 1 baje tak utha lein, nuts nahi hain"*.
- **Flow:**
  1. Client sends raw text to `POST /api/v1/ai/extract-listing-draft` (opt-in, rate-limited).
  2. Backend scrubs phone numbers/addresses, invokes Vercel AI SDK structured output constrained by a strict Zod schema (`title`, `categoryId`, `totalQuantity`, `quantityUnit`, `storageCondition`, `suggestedDeadlineMinutes`, `uncertainFields[]`).
  3. Backend returns **unsaved draft JSON** + flags any uncertain/missing fields (e.g., `allergens`, `preparedAt`, `foodExpiryAt`).
  4. Frontend populates the standard listing form with highlighted review badges. Donor MUST review every field, check allergens, tick `donorSafetyAttested: true`, and manually click **Publish**.

### A.4 Phase 4 Feature 2: Expiry-Risk & Outreach Triage
- **Stage 1 (Deterministic Scoring — Available in MVP Worker):** Scores nearby verified NGOs by proximity, historical pickup completion rate, urgency, and category fit.
- **Stage 2 (Phase 4 Triage Agent):** When a published listing reaches 50% of its pickup window with >40% quantity unreserved, a read-only MCP tool (`getListingUnclaimedSnapshot`, `listNearbyVerifiedNgosSummary`) analyzes why it may go unclaimed (e.g., late hour, large bulk quantity) and recommends actionable outreach adjustments to the donor/ops coordinator (e.g., *"Expand alert radius to 15 km or enable Auto-Accept for verified NGOs"*).

---

## Part B: Development-Time AI Coding Agent Workflow (Active Day 0)

FoodLoop is architected for **industrialized agentic engineering** across Google Antigravity, Claude Code, and Cursor:

### B.1 Always-On Context Layer
- `AGENTS.md` (Root, <24 KB, zero YAML frontmatter): Global constitution, read order, conflict precedence, and all non-negotiable invariants.
- `.agents/rules/*.md` (Flat directory, `trigger: always_on`):
  - `concurrency-and-invariants.md`
  - `compliance-and-food-safety.md`
  - `privacy-and-ai-boundary.md`
  - `typescript-and-architecture.md`

### B.2 Phase & Audit Slash-Command Skills (`.agents/skills/<name>/SKILL.md`)
- **Lifecycle Skills:** `/bootstrap`, `/phase-0-concurrency-poc`, `/phase-1-core-mvp`, `/phase-2-geo-handover-outbox`, `/phase-3-compliance-analytics`, `/phase-4-ai-assistant`.
- **Guardrail Skills:** `/audit-concurrency-security`, `/audit-pfa-compliance`, `/scope-guard`, `/docs-sync`.

### B.3 Automated Drift Prevention
Every PR and local commit runs `node scripts/check_consistency.mjs`, verifying that all required docs, skills, rules, Drizzle invariants, PostGIS GiST index, and AI safety flags remain strictly synchronized.
