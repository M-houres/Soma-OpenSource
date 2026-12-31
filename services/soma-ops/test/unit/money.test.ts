import { describe, expect, it } from "vitest";
import { AppError } from "../../src/lib/errors.js";
import {
  applyCostMultiplierToPoints,
  calculateProviderCostMicros,
  calculateUsagePoints,
  parseBigInt,
  requirePositivePoints,
  toSafeNumber
} from "../../src/lib/money.js";

describe("money and point calculations", () => {
  it("calculates integer points with a single ceiling for the request", () => {
    const result = calculateUsagePoints(
      {
        inputPointsPerMillion: 1_000_000n,
        cachedInputPointsPerMillion: 500_000n,
        outputPointsPerMillion: 2_000_000n
      },
      { inputTokens: 3n, cachedInputTokens: 2n, outputTokens: 1n }
    );

    expect(result).toEqual({
      inputPoints: 3n,
      cachedInputPoints: 1n,
      outputPoints: 2n,
      totalPoints: 6n
    });
  });

  it("rounds once for the whole request instead of once per category", () => {
    const result = calculateUsagePoints(
      {
        inputPointsPerMillion: 400_000n,
        cachedInputPointsPerMillion: 400_000n,
        outputPointsPerMillion: 400_000n
      },
      { inputTokens: 1n, cachedInputTokens: 1n, outputTokens: 1n }
    );
    // 0.4 + 0.4 + 0.4 = 1.2 charged once as 2, not 1 + 1 + 1 = 3.
    expect(result.totalPoints).toBe(2n);
    expect(result.inputPoints + result.cachedInputPoints + result.outputPoints).toBe(2n);
  });

  it("charges at least one point for any positive fractional usage", () => {
    const result = calculateUsagePoints(
      {
        inputPointsPerMillion: 1n,
        cachedInputPointsPerMillion: 1n,
        outputPointsPerMillion: 1n
      },
      { inputTokens: 1n, cachedInputTokens: 1n, outputTokens: 1n }
    );
    expect(result.totalPoints).toBe(1n);
  });

  it("applies the database-configured cost multiplier with integer ceiling", () => {
    const result = calculateUsagePoints(
      {
        inputPointsPerMillion: 1_000_000n,
        cachedInputPointsPerMillion: 0n,
        outputPointsPerMillion: 0n,
        costMultiplierBps: 15_000n
      },
      { inputTokens: 1n, cachedInputTokens: 0n, outputTokens: 0n }
    );
    expect(result.inputPoints).toBe(2n);
  });

  it("derives the public per-million price by applying the multiplier once", () => {
    expect(applyCostMultiplierToPoints(2007n, 30_000n)).toBe(6_021n);
    expect(applyCostMultiplierToPoints(40n, 30_000n)).toBe(120n);
    expect(applyCostMultiplierToPoints(8_026n, 30_000n)).toBe(24_078n);
  });

  it("calculates supplier micros with the uncached and cached token split", () => {
    const cost = calculateProviderCostMicros(
      {
        inputMicrosPerMillion: 1_000_000n,
        cachedInputMicrosPerMillion: 100_000n,
        outputMicrosPerMillion: 2_000_000n
      },
      { inputTokens: 4n, cachedInputTokens: 8n, outputTokens: 5n }
    );
    expect(cost).toBe(15n);
  });

  it("rejects negative supplier cost rates", () => {
    expect(() =>
      calculateProviderCostMicros(
        {
          inputMicrosPerMillion: -1n,
          cachedInputMicrosPerMillion: 0n,
          outputMicrosPerMillion: 0n
        },
        { inputTokens: 1n, cachedInputTokens: 0n, outputTokens: 0n }
      )
    ).toThrow(AppError);
  });

  it("rejects unsafe API integer conversion", () => {
    expect(() => toSafeNumber(BigInt(Number.MAX_SAFE_INTEGER) + 1n, "balance")).toThrow(AppError);
  });

  it("parses and validates integer inputs without floating point", () => {
    expect(parseBigInt("9007199254740993", "value")).toBe(9_007_199_254_740_993n);
    expect(() => parseBigInt(1.5, "value")).toThrow(AppError);
    expect(() => requirePositivePoints(0n, "points")).toThrow(AppError);
  });
});
