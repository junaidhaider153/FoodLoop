#!/usr/bin/env node
/**
 * Runs a database-backed test suite (tests/<suite>/).
 * Why: `pnpm --filter ... --if-present` exits 0 when nothing exists, so Gate G0 could pass with no tests.
 * Rule: skipping is allowed only before the reservation engine exists (before ticket T0.4).
 * After that, a missing or empty suite FAILS.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";

const suite = process.argv[2];
if (!["integration", "concurrency"].includes(suite)) {
  console.error("Usage: node scripts/run_db_tests.mjs <integration|concurrency>");
  process.exit(2);
}

if (!fs.existsSync("apps/api/src/modules/reservations")) {
  console.log(`[${suite}] SKIPPED: reservation engine not built yet (T0.4). This is NOT a pass for Gate G0.`);
  process.exit(0);
}

// One file at a time: suites share one database.
const res = spawnSync("pnpm", ["exec", "vitest", "run", "--dir", `tests/${suite}`, "--no-file-parallelism"], {
  stdio: "inherit",
  shell: process.platform === "win32",
});
process.exit(res.status ?? 1);
