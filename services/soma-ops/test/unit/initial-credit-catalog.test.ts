import { describe, expect, it } from "vitest";
import { INITIAL_CREDIT_CATALOG } from "../../src/catalog/initial-credit-catalog.js";

describe("initial credit catalog", () => {
  it("lists the production packages in order with unique codes", () => {
    const codes = INITIAL_CREDIT_CATALOG.map((item) => item.code);
    expect(new Set(codes).size).toBe(codes.length);
    expect(INITIAL_CREDIT_CATALOG.map((item) => item.sortOrder)).toEqual([10, 20, 30, 40]);
  });

  it("keeps per-yuan value increasing across four research tiers", () => {
    const ratios = INITIAL_CREDIT_CATALOG.map(
      (item) => item.points / (item.priceCents / 100)
    );
    expect(ratios).toEqual([...ratios].sort((left, right) => left - right));
    expect(ratios.every((ratio) => ratio >= 1000)).toBe(true);
  });

  it("cannot expose paid sales by itself", () => {
    for (const item of INITIAL_CREDIT_CATALOG) {
      expect(item.isActive).toBe(true);
      expect(item.metadata.paidSalesEnabled).toBe(false);
    }
  });
});
