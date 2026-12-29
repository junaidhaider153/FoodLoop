#!/usr/bin/env node
/**
 * FoodLoop Documentation, Antigravity Rules/Skills, Drizzle/PostGIS & Invariant Consistency Checker.
 * Run before every commit (`node scripts/check_consistency.mjs` or `pnpm run check:docs`).
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const errors = [];
const warnings = [];

function mustExist(rel) {
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full)) {
    errors.push(`Missing required file: ${rel}`);
    return null;
  }
  return full;
}

function read(rel) {
  const full = mustExist(rel);
  return full ? fs.readFileSync(full, "utf8") : "";
}

// 1. Required scaffold, config, schema, contract, and documentation files
const requiredFiles = [
  "AGENTS.md",
  "ANTIGRAVITY_MASTER_PROMPT.md",
  "README.md",
  "SECURITY.md",
  "CONTRIBUTING.md",
  "LICENSE",
  "Makefile",
  ".env.example",
  ".nvmrc",
  ".gitignore",
  "docker-compose.yml",
  "drizzle.config.ts",
  "package.json",
  "pnpm-workspace.yaml",
  "tsconfig.base.json",
  ".github/workflows/ci.yml",
  "configs/reservation_policy.yaml",
  "configs/geospatial.yaml",
  "configs/compliance_punjab.yaml",
  "configs/agent.yaml",
  "database/drizzle/schema.ts",
  "database/sql/001_postgis_and_invariants.sql",
  "database/sql/002_seed_synthetic_punjab.sql",
  "packages/contracts/package.json",
  "packages/contracts/tsconfig.json",
  "packages/contracts/src/index.ts",
  "packages/contracts/src/enums.ts",
  "packages/contracts/src/schemas.ts",
  "packages/contracts/src/state-machine.ts",
  "packages/contracts/src/compliance.ts",
  "packages/contracts/test/rules.test.ts",
  "database/migrations/meta/_journal.json",
  "scripts/init_db.mjs",
  "reports/TEMPLATE_phase0_concurrency_poc.md",
  "docs/PRD.md",
  "docs/TRD.md",
  "docs/TDD.md",
  "docs/SRS.md",
  "docs/ROADMAP.md",
  "docs/DEVELOPMENT_PLAN.md",
  "docs/LESSONS_FROM_PROTOTYPE.md",
  "docs/MVP_FAST_TRACK.md",
  "docs/AI_AGENT_ARCHITECTURE.md",
  "docs/ARCHITECTURE.md",
  "docs/DATABASE_SCHEMA.md",
  "docs/API_DOCUMENTATION.md",
  "docs/TESTING_STRATEGY.md",
  "docs/DEPLOYMENT.md",
  "docs/DECISION_LOG.md",
  "docs/UI_SPEC.md",
  "docs/RESEARCH_AND_VERIFICATION.md",
  "docs/ANTIGRAVITY_GUIDE.md",
  "docs/PRIVACY_AND_TERMS_DRAFT.md",
  "docs/REVIEW_REPORT.md",
  "docs/CHANGELOG.md",
  "docs/RISKS_AND_VALIDATION.md",
  "scripts/run_db_tests.mjs",
];
for (const f of requiredFiles) mustExist(f);

// 2. AGENTS.md must have NO YAML frontmatter and stay under 24 KB
const agentsMd = read("AGENTS.md");
if (agentsMd.startsWith("---")) errors.push("AGENTS.md must NOT contain YAML frontmatter.");
if (Buffer.byteLength(agentsMd, "utf8") > 24000) errors.push("AGENTS.md exceeds the 24,000-byte Antigravity limit.");

// 3. Validate flat .agents/rules/*.md (<24 KB + valid trigger)
const rulesDir = path.join(ROOT, ".agents/rules");
if (!fs.existsSync(rulesDir)) {
  errors.push("Missing .agents/rules directory.");
} else {
  const ruleFiles = fs.readdirSync(rulesDir, { withFileTypes: true });
  let count = 0;
  for (const entry of ruleFiles) {
    if (entry.isDirectory()) {
      errors.push(`.agents/rules/${entry.name} is a subfolder — Antigravity requires a flat rules directory.`);
      continue;
    }
    if (!entry.name.endsWith(".md")) continue;
    count++;
    const txt = fs.readFileSync(path.join(rulesDir, entry.name), "utf8");
    if (Buffer.byteLength(txt, "utf8") > 24000) errors.push(`.agents/rules/${entry.name} exceeds 24,000 bytes.`);
    if (!txt.startsWith("---") || !txt.includes("trigger: always_on")) {
      errors.push(`.agents/rules/${entry.name} missing valid frontmatter with trigger: always_on.`);
    }
  }
  if (count === 0) errors.push("No rule markdown files found in .agents/rules/.");
}

// 4. Validate .agents/skills/<name>/SKILL.md frontmatter
const expectedSkills = [
  "bootstrap",
  "phase-0-concurrency-poc",
  "phase-1-core-mvp",
  "phase-2-geo-handover-outbox",
  "phase-3-compliance-analytics",
  "phase-4-ai-assistant",
  "audit-concurrency-security",
  "audit-pfa-compliance",
  "scope-guard",
  "docs-sync",
];
for (const skill of expectedSkills) {
  const txt = read(`.agents/skills/${skill}/SKILL.md`);
  if (txt && (!txt.startsWith("---") || !txt.includes(`name: ${skill}`))) {
    errors.push(`.agents/skills/${skill}/SKILL.md missing valid frontmatter with name: ${skill}`);
  }
}

// 5. Verify critical domain & safety invariants in configs and schema
const agentYaml = read("configs/agent.yaml");
if (!agentYaml.includes("enabled: false")) {
  errors.push("configs/agent.yaml MUST keep post_mvp_ai_assistant.enabled: false in MVP.");
}
if (!agentYaml.includes("food_safety_certification: false")) {
  errors.push("configs/agent.yaml MUST explicitly set food_safety_certification: false.");
}

const complianceYaml = read("configs/compliance_punjab.yaml");
if (!complianceYaml.includes("pdpb_enacted: false")) {
  errors.push("configs/compliance_punjab.yaml MUST state pdpb_enacted: false.");
}
if (!complianceYaml.includes("nacta_proscribed_list_checked")) {
  errors.push("configs/compliance_punjab.yaml MUST require nacta_proscribed_list_checked.");
}
if (!complianceYaml.includes('enforce_mode: "block"')) {
  errors.push('configs/compliance_punjab.yaml MUST set enforce_mode: "block" (ADR-018).');
}

const schemaTs = read("database/drizzle/schema.ts");
for (const invariant of [
  "donations_collected_lte_committed",
  "donations_committed_lte_total",
  "donations_deadline_lte_expiry",
  "collectionTokens",
  "idempotencyKeys",
  "notificationOutbox",
  "pccRegistrationNumber",
  "authTokens",
  "publicLocation",
  "donorReportedQuantity",
]) {
  if (!schemaTs.includes(invariant)) {
    errors.push(`database/drizzle/schema.ts missing required symbol/invariant: ${invariant}`);
  }
}

const postgisSql = read("database/sql/001_postgis_and_invariants.sql");
if (!postgisSql.includes("USING GIST ((public_location::geography))")) {
  errors.push("database/sql/001_postgis_and_invariants.sql missing functional public_location geography GiST index.");
}
if (postgisSql.indexOf("ALTER COLUMN %I TYPE geometry(Point,4326)") > postgisSql.indexOf("USING GIST ((public_location::geography))")) {
  errors.push("database/sql/001_postgis_and_invariants.sql MUST enforce SRID 4326 BEFORE creating functional GiST indexes.");
}
if (!postgisSql.includes("trg_audit_logs_append_only")) {
  errors.push("database/sql/001_postgis_and_invariants.sql missing append-only audit_logs trigger.");
}

const drizzleConfig = read("drizzle.config.ts");
if (!drizzleConfig.includes('extensionsFilters: ["postgis"]')) {
  errors.push('drizzle.config.ts missing extensionsFilters: ["postgis"].');
}

// 6. Verify no unescaped placeholder tokens or leaked secrets
const envExample = read(".env.example");
if (envExample.includes("eyJhbGci")) {
  errors.push(".env.example appears to contain a real JWT token.");
}

// 7. Guard against known drift
const compose = read("docker-compose.yml");
if (compose.includes("minio/minio")) errors.push("docker-compose.yml uses the unmaintained minio/minio image (ADR-019).");

// Every `docs/X.md` mentioned anywhere must exist
const mdFiles = ["README.md", "AGENTS.md", "ANTIGRAVITY_MASTER_PROMPT.md", "CONTRIBUTING.md"].concat(
  fs.readdirSync(path.join(ROOT, "docs")).map((f) => `docs/${f}`)
);
for (const file of mdFiles) {
  for (const [ref] of read(file).matchAll(/docs\/[A-Z0-9_]+\.md/g)) {
    if (!fs.existsSync(path.join(ROOT, ref))) errors.push(`${file} references missing file ${ref}`);
  }
}

// Ticket IDs in skills must exist in the development plan
const plan = read("docs/DEVELOPMENT_PLAN.md");
for (const skill of expectedSkills) {
  for (const [id] of read(`.agents/skills/${skill}/SKILL.md`).matchAll(/T\d\.\d+/g)) {
    if (!plan.includes(`**${id}**`)) errors.push(`skill ${skill} mentions unknown ticket ${id}`);
  }
}

if (warnings.length > 0) {
  console.warn("Warnings:");
  for (const w of warnings) console.warn("  - " + w);
}

if (errors.length > 0) {
  console.error("FoodLoop consistency check FAILED:");
  for (const e of errors) console.error("  [ERROR] " + e);
  process.exit(1);
}

console.log(`FoodLoop consistency check PASSED (${requiredFiles.length} required files + ${expectedSkills.length} skills + schema/config invariants verified).`);
