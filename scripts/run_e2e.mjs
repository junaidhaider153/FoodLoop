#!/usr/bin/env node
import "dotenv/config";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertLocalDatabaseUrl } from "./db-guard.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

const testDbUrl = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
assertLocalDatabaseUrl(testDbUrl, "Playwright E2E runner");

const apiPort = Number(process.env.E2E_API_PORT ?? 4000);
const webPort = Number(process.env.E2E_WEB_PORT ?? 3100);
const apiBaseUrl = `http://127.0.0.1:${apiPort}`;
const webBaseUrl = `http://127.0.0.1:${webPort}`;

function runSyncOrThrow(cmd, args, extraEnv = {}) {
  const res = spawnSync(cmd, args, {
    cwd: root,
    stdio: "inherit",
    shell: process.platform === "win32",
    env: { ...process.env, ...extraEnv },
  });
  if (res.status !== 0) {
    throw new Error(`Command failed (${res.status}): ${cmd} ${args.join(" ")}`);
  }
}

async function waitForHttpOk(url, label, timeoutMs = 45_000) {
  const deadline = Date.now() + timeoutMs;
  let lastErr = "no response";
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
      lastErr = `HTTP ${res.status}`;
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timed out waiting for ${label} at ${url} (last error: ${lastErr})`);
}

function killTree(child) {
  if (!child || child.exitCode !== null || !child.pid) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  } else {
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      try {
        child.kill("SIGTERM");
      } catch {
        // already exited
      }
    }
  }
}

async function main() {
  // Ensure compiled API and Next.js build exist so E2E is self-contained
  const apiEntry = path.join(root, "apps", "api", "dist", "main.js");
  const webBuildId = path.join(root, "apps", "web", ".next", "BUILD_ID");
  if (!fs.existsSync(apiEntry) || !fs.existsSync(webBuildId)) {
    console.log("[e2e] Building workspace before starting E2E servers...");
    runSyncOrThrow("pnpm", ["run", "build"]);
  }

  const sharedEnv = {
    ...process.env,
    NODE_ENV: "test",
    DATABASE_URL: testDbUrl,
    TEST_DATABASE_URL: testDbUrl,
    PORT: String(apiPort),
    API_INTERNAL_ORIGIN: apiBaseUrl,
    WEB_ORIGIN: webBaseUrl,
    WEB_APP_URL: webBaseUrl,
    AUTH_PROVIDER: "local_jwt",
    JWT_ACCESS_SECRET:
      process.env.JWT_ACCESS_SECRET ||
      "e2e-access-secret-not-for-production-0000000000000000000000",
    JWT_REFRESH_SECRET:
      process.env.JWT_REFRESH_SECRET ||
      "e2e-refresh-secret-not-for-production-000000000000000000000",
    COLLECTION_TOKEN_HMAC_SECRET:
      process.env.COLLECTION_TOKEN_HMAC_SECRET ||
      "e2e-hmac-secret-not-for-production-000000000000000000000000",
    AI_ASSISTANT_ENABLED: "false",
  };

  console.log(`[e2e] Starting API on ${apiBaseUrl} against TEST_DATABASE_URL...`);
  const apiChild = spawn(process.execPath, [apiEntry], {
    cwd: root,
    stdio: ["ignore", "pipe", "pipe"],
    detached: process.platform !== "win32",
    env: sharedEnv,
  });
  apiChild.stderr.on("data", (d) => process.stderr.write(`[api] ${d}`));

  console.log(`[e2e] Starting Next.js web on ${webBaseUrl}...`);
  const webChild = spawn(
    "pnpm",
    ["--filter", "@foodloop/web", "exec", "next", "start", "-H", "127.0.0.1", "-p", String(webPort)],
    {
      cwd: root,
      stdio: ["ignore", "pipe", "pipe"],
      shell: process.platform === "win32",
      detached: process.platform !== "win32",
      env: {
        ...sharedEnv,
        PORT: String(webPort),
      },
    }
  );
  webChild.stderr.on("data", (d) => process.stderr.write(`[web] ${d}`));

  try {
    await waitForHttpOk(`${apiBaseUrl}/api/v1/health/ready`, "API /health/ready");
    await waitForHttpOk(`${webBaseUrl}/login`, "Next.js /login");
    console.log("[e2e] Servers ready. Running Playwright suite...");

    const extraArgs = process.argv.slice(2);
    const pw = spawnSync("pnpm", ["exec", "playwright", "test", ...extraArgs], {
      cwd: root,
      stdio: "inherit",
      shell: process.platform === "win32",
      env: {
        ...sharedEnv,
        E2E_WEB_URL: webBaseUrl,
        E2E_API_URL: apiBaseUrl,
      },
    });
    process.exitCode = pw.status ?? 1;
  } finally {
    killTree(webChild);
    killTree(apiChild);
  }
}

main().catch((err) => {
  console.error(`[e2e] FAILED: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
