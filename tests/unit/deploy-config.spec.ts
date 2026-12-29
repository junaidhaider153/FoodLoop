import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

describe("T1.9 walking-skeleton production deploy artifacts", () => {
  const dockerfiles = [
    "infra/docker/api.Dockerfile",
    "infra/docker/worker.Dockerfile",
    "infra/docker/web.Dockerfile",
    "infra/docker/migrate.Dockerfile",
  ];

  it("includes all 4 production Dockerfiles running as non-root node user", () => {
    for (const rel of dockerfiles) {
      const content = fs.readFileSync(path.join(ROOT, rel), "utf8");
      expect(content).toContain("FROM node:24-alpine");
      expect(content).toContain("USER node");
    }
  });

  it("enforces ADR-020 single-VM production security in docker-compose.prod.yml and Caddyfile", () => {
    const compose = fs.readFileSync(path.join(ROOT, "docker-compose.prod.yml"), "utf8");
    expect(compose).not.toContain("5432:5432");
    expect(compose).not.toContain("foodloop_dev");
    expect(compose).toContain('AI_ASSISTANT_ENABLED: "false"');
    expect(compose).toContain("postgis/postgis:16-3.4-alpine");
    expect(compose).toContain("profiles: [\"migrate\"]");

    const caddy = fs.readFileSync(path.join(ROOT, "infra/caddy/Caddyfile"), "utf8");
    expect(caddy).toContain("reverse_proxy api:4000");
    expect(caddy).toContain("reverse_proxy web:3000");
    expect(caddy).toContain("Strict-Transport-Security");

    const workflow = fs.readFileSync(path.join(ROOT, ".github/workflows/deploy-images.yml"), "utf8");
    for (const rel of dockerfiles) {
      expect(workflow).toContain(rel);
    }
  });
});
