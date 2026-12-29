# Antigravity Master Prompt — FoodLoop (v1.4)

Reusable phase & audit workflows live as **Skills** in `.agents/skills/<name>/SKILL.md` (invoked as `/<name>`). `AGENTS.md` and `.agents/rules/*.md` load automatically on every chat. Full setup guide: `docs/ANTIGRAVITY_GUIDE.md`.

## How to Work (Minimize Planning Overhead, Ship MVP Fast)

1. Open `foodloop/` as the workspace root in **Google Antigravity** (or Claude Code / Cursor).
2. Run **`/bootstrap`** once on Day 0 to verify Node `>=24`, `pnpm`, Docker (PostGIS, SeaweedFS, Mailpit), `.env`, and `node scripts/check_consistency.mjs`.
3. Execute **one phase skill at a time**, starting with **`/phase-0-concurrency-poc`** (prove 50 parallel reservation requests allocate exact inventory with zero over-allocation BEFORE building full UI).
4. Start every ticket in a fresh chat with `/plan` using the prompt template in `docs/DEVELOPMENT_PLAN.md` §7. Approve the plan ONLY when every touched file belongs to the active ticket.
5. After every ticket: run `pnpm run gate` (plus `pnpm run test:concurrency` on reservation/expiry tickets), review the diff, and commit with `[T#.#]`.
6. Run `/audit-concurrency-security`, `/audit-pfa-compliance`, or `/scope-guard` before merging critical PRs.

## Skill Index

| Skill | Use When | Tickets |
| :--- | :--- | :--- |
| `/bootstrap` | Day 0 | T0.0 |
| `/phase-0-concurrency-poc` | Scaffold and concurrency proof | T0.1–T0.5 |
| `/phase-1-core-mvp` | Auth, onboarding, approval, listings, reservations, expiry, first deploy | T1.1–T1.9, T3.1, T3.2 (queue), T2.7 |
| `/phase-2-geo-handover-outbox` | Discovery list, handover, notifications | T2.1–T2.6, T2.8 |
| `/phase-3-compliance-analytics` | Disputes, export, security, backups, retention | T3.3–T3.8 |
| `/phase-4-ai-assistant` | Only after Gate G3 | T4.1–T4.4 |
| `/audit-concurrency-security` | Before merging reservation, expiry, auth, upload or location changes | guardrail |
| `/audit-pfa-compliance` | Before merging verification, shelf-life or export changes | guardrail |
| `/scope-guard` | When scope starts creeping | guardrail |
| `/docs-sync` | After behaviour or config changes | guardrail |

## MVP Fast-Track Rule

Follow the order in `docs/DEVELOPMENT_PLAN.md` Phases 0–3. P1 and Phase 4 wait until the pilot is running.
