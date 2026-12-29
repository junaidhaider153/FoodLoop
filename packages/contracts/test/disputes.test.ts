import { describe, expect, it } from "vitest";
import { canOpenDispute } from "../src/index.js";

describe("disputes", () => {
  it("cannot freeze stock before a handover", () => {
    expect(canOpenDispute("ACCEPTED", null)).toBe(false);
    expect(canOpenDispute("READY_FOR_PICKUP", null)).toBe(false);
  });
  it("is allowed after the donor confirms", () => {
    expect(canOpenDispute("ACCEPTED", new Date())).toBe(true);
    expect(canOpenDispute("READY_FOR_PICKUP", new Date())).toBe(true);
  });
  it("is never allowed from a final or disputed state", () => {
    for (const s of ["COMPLETED", "CANCELLED", "EXPIRED", "DECLINED", "DISPUTED"] as const)
      expect(canOpenDispute(s, new Date())).toBe(false);
  });
});
