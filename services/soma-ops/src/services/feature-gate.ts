import type pg from "pg";
import { getFeatureFlags, getSiteSettings, type FeatureFlags } from "../db/settings.js";
import { AppError } from "../lib/errors.js";

export async function assertSomaAvailable(
  pool: pg.Pool,
  feature?: keyof FeatureFlags
): Promise<void> {
  const [features, site] = await Promise.all([getFeatureFlags(pool), getSiteSettings(pool)]);
  if (!features || !site) {
    throw new AppError(
      503,
      "public_config_not_configured",
      "Required Soma public configuration is missing."
    );
  }
  if (site.maintenanceMode) {
    throw new AppError(503, "maintenance_mode", site.maintenanceMessage || "Soma is under maintenance.");
  }
  if (feature && !features[feature]) {
    throw new AppError(503, "feature_disabled", `Soma feature ${feature} is disabled.`);
  }
}

export async function assertPlatformAllowed(
  pool: pg.Pool,
  platform: "windows" | "macos" | "linux" | "unknown"
): Promise<void> {
  if (platform === "unknown") return;
  const site = await getSiteSettings(pool);
  if (!site) {
    throw new AppError(
      503,
      "public_config_not_configured",
      "Required Soma public configuration is missing."
    );
  }
  if (!site.allowedPlatforms.includes(platform)) {
    throw new AppError(409, "platform_not_allowed", `Soma is not enabled for ${platform}.`);
  }
}

