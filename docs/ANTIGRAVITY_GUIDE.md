# Google Antigravity Setup Guide — FoodLoop

**Document Version:** 1.4 | **Date:** 2026-12-29 | Checked against `antigravity.google/docs` on this date.

## 1. What Antigravity loads
- `AGENTS.md` (root): always active.
- `.agents/rules/*.md`: flat folder; each file needs frontmatter with `trigger:` (`always_on`, `model_decision`, `glob`, `manual`). A file with a wrong trigger is silently ignored.
- `.agents/skills/<name>/SKILL.md`: type `/<name>` to run.
- Limits: 24,000 bytes per rule file; 20,000 tokens shared by all always-on rules (larger files are demoted to pointers). The checker enforces the byte limit.

Claude Code and Cursor users can use the same files, but may need to point their tool at `.agents/`.

## 2. Daily loop
1. Open `foodloop/` as the workspace. Fresh chat per ticket.
2. `/plan` with the template in `docs/DEVELOPMENT_PLAN.md` §7. Comment on the plan, then approve.
3. Run the gate yourself; do not accept "tests pass" without the output.
4. Read the diff. Commit `[T#.#]`.
5. Before merging reservation, auth, upload or location work: `/audit-concurrency-security`. Verification or export work: `/audit-pfa-compliance`.

## 3. Safe agent settings
- Keep terminal commands on review/ask for anything that deletes, pushes, deploys or touches a remote database.
- Never paste production secrets into a chat; keep production `.env` only on the server.
- If the agent repeats a mistake, add one line to a rule file rather than re-explaining.
