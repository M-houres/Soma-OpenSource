import { AppError } from "./errors.js";

export interface ModelPriceInput {
  inputPointsPerMillion: bigint;
  cachedInputPointsPerMillion: bigint;
  outputPointsPerMillion: bigint;
  costMultiplierBps?: bigint;
}

export interface TokenUsageInput {
  inputTokens: bigint;
  cachedInputTokens: bigint;
  outputTokens: bigint;
}

export interface UsageChargeBreakdown {
  inputPoints: bigint;
  cachedInputPoints: bigint;
  outputPoints: bigint;
  totalPoints: bigint;
}

export interface ProviderCostRates {
  inputMicrosPerMillion: bigint;
  cachedInputMicrosPerMillion: bigint;
  outputMicrosPerMillion: bigint;
}

const MILLION = 1_000_000n;
const BASIS_POINTS = 10_000n;

function ceilDivide(value: bigint, divisor: bigint): bigint {
  if (value <= 0n) return 0n;
  return (value + divisor - 1n) / divisor;
}

export function calculateUsagePoints(
  price: ModelPriceInput,
  usage: TokenUsageInput
): UsageChargeBreakdown {
  if (usage.inputTokens < 0n || usage.cachedInputTokens < 0n || usage.outputTokens < 0n) {
    throw new AppError(400, "invalid_token_usage", "Token counts must not be negative.");
  }

  const multiplier = price.costMultiplierBps ?? BASIS_POINTS;
  if (multiplier < BASIS_POINTS) {
    throw new AppError(400, "invalid_cost_multiplier", "Cost multiplier must be at least 10000 bps.");
  }
  const divisor = MILLION * BASIS_POINTS;
  const inputNumerator = usage.inputTokens * price.inputPointsPerMillion * multiplier;
  const cachedNumerator = usage.cachedInputTokens * price.cachedInputPointsPerMillion * multiplier;
  const outputNumerator = usage.outputTokens * price.outputPointsPerMillion * multiplier;

  // One ceiling for the whole request, matching Codar: rounding each token
  // category up on its own overcharges any request that mixes input, cache and
  // output by up to two points.
  const totalPoints = ceilDivide(inputNumerator + cachedNumerator + outputNumerator, divisor);

  // Split the rounded total across the categories with the largest-remainder
  // method so the breakdown still adds up to the amount actually charged.
  const buckets = [
    { numerator: inputNumerator, points: inputNumerator / divisor, remainder: inputNumerator % divisor },
    {
      numerator: cachedNumerator,
      points: cachedNumerator / divisor,
      remainder: cachedNumerator % divisor
    },
    { numerator: outputNumerator, points: outputNumerator / divisor, remainder: outputNumerator % divisor }
  ];
  let leftover = totalPoints;
  for (const bucket of buckets) leftover -= bucket.points;
  while (leftover > 0n) {
    let best: (typeof buckets)[number] | undefined;
    for (const bucket of buckets) {
      if (bucket.numerator <= 0n || bucket.remainder < 0n) continue;
      if (!best || bucket.remainder > best.remainder) best = bucket;
    }
    if (!best) break;
    best.points += 1n;
    best.remainder = -1n;
    leftover -= 1n;
  }
  const [inputBucket, cachedBucket, outputBucket] = buckets;

  return {
    inputPoints: inputBucket?.points ?? 0n,
    cachedInputPoints: cachedBucket?.points ?? 0n,
    outputPoints: outputBucket?.points ?? 0n,
    totalPoints
  };
}

export function applyCostMultiplierToPoints(
  pointsPerMillion: bigint,
  costMultiplierBps: bigint
): bigint {
  if (pointsPerMillion < 0n) {
    throw new AppError(400, "invalid_points", "Points per million must not be negative.");
  }
  if (costMultiplierBps < BASIS_POINTS) {
    throw new AppError(400, "invalid_cost_multiplier", "Cost multiplier must be at least 10000 bps.");
  }
  return ceilDivide(pointsPerMillion * costMultiplierBps, BASIS_POINTS);
}

export function calculateProviderCostMicros(
  rates: ProviderCostRates,
  usage: TokenUsageInput
): bigint {
  if (
    rates.inputMicrosPerMillion < 0n ||
    rates.cachedInputMicrosPerMillion < 0n ||
    rates.outputMicrosPerMillion < 0n
  ) {
    throw new AppError(400, "invalid_provider_cost_rates", "Provider cost rates must not be negative.");
  }
  if (usage.inputTokens < 0n || usage.cachedInputTokens < 0n || usage.outputTokens < 0n) {
    throw new AppError(400, "invalid_token_usage", "Token counts must not be negative.");
  }
  return ceilDivide(
    usage.inputTokens * rates.inputMicrosPerMillion +
      usage.cachedInputTokens * rates.cachedInputMicrosPerMillion +
      usage.outputTokens * rates.outputMicrosPerMillion,
    MILLION
  );
}

export function toSafeNumber(value: bigint | number | string, field: string): number {
  const bigintValue = typeof value === "bigint" ? value : BigInt(value);
  if (bigintValue > BigInt(Number.MAX_SAFE_INTEGER) || bigintValue < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new AppError(500, "integer_overflow", `The ${field} value exceeds the API integer range.`);
  }
  return Number(bigintValue);
}

export function parseBigInt(value: unknown, field: string): bigint {
  if (typeof value === "bigint") return value;
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) {
      throw new AppError(400, "invalid_integer", `${field} must be a safe integer.`);
    }
    return BigInt(value);
  }
  if (typeof value === "string" && /^-?\d+$/.test(value)) return BigInt(value);
  throw new AppError(400, "invalid_integer", `${field} must be an integer.`);
}

export function requirePositivePoints(value: bigint, field: string): bigint {
  if (value <= 0n) {
    throw new AppError(400, "invalid_points", `${field} must be greater than zero.`);
  }
  return value;
}
