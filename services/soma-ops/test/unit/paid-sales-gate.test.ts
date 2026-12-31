import { describe, expect, it } from "vitest";
import { isPackagePaidSalesEnabled } from "../../src/services/paid-sales-gate.js";

describe("paid-sales package activation", () => {
  it("fails closed unless the package explicitly opts into paid sales", () => {
    expect(isPackagePaidSalesEnabled({ paidSalesEnabled: true })).toBe(true);
    expect(isPackagePaidSalesEnabled({ paidSalesEnabled: false })).toBe(false);
    expect(isPackagePaidSalesEnabled({ paidSalesEnabled: "true" })).toBe(false);
    expect(isPackagePaidSalesEnabled({})).toBe(false);
    expect(isPackagePaidSalesEnabled(null)).toBe(false);
    expect(isPackagePaidSalesEnabled([])).toBe(false);
  });
});
