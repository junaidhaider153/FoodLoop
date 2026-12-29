import { describe, expect, it } from "vitest";
import { assertLocalDatabaseUrl } from "../helpers/test-db.js";

describe("local-only database guard (T0.1)", () => {
  it("allows localhost, 127.0.0.1, and IPv6 loopback", () => {
    expect(() =>
      assertLocalDatabaseUrl("postgresql://foodloop:foodloop_dev@localhost:5432/foodloop_test")
    ).not.toThrow();
    expect(() =>
      assertLocalDatabaseUrl("postgresql://foodloop:foodloop_dev@127.0.0.1:5432/foodloop_test")
    ).not.toThrow();
    expect(() =>
      assertLocalDatabaseUrl("postgres://foodloop:foodloop_dev@[::1]:5432/foodloop_test")
    ).not.toThrow();
  });

  it("refuses remote, cloud, private LAN, or malformed database URLs", () => {
    const forbidden = [
      undefined,
      "",
      "not-a-url",
      "http://localhost:5432/foodloop_test",
      "postgresql://user:pass@db.project.supabase.co:5432/postgres",
      "postgresql://user:pass@prod.foodloop.pk:5432/foodloop",
      "postgresql://user:pass@10.0.0.12:5432/foodloop",
      "postgresql://user:pass@192.168.1.50:5432/foodloop",
      "postgresql://user:pass@postgres.internal:5432/foodloop",
    ];
    for (const url of forbidden) {
      expect(() => assertLocalDatabaseUrl(url, "TEST_DATABASE_URL")).toThrow(/db-guard/);
    }
  });
});
