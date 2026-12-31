import type { FastifyInstance } from "fastify";
import type pg from "pg";
import type { AppConfig } from "../config.js";
import type { AppServices } from "../app.js";
import { registerAdminAuthRoutes } from "./admin-auth.js";
import { registerAdminUserRoutes } from "./admin-users.js";
import { registerAdminOrderRoutes } from "./admin-orders.js";
import { registerAdminModelPriceRoutes } from "./admin-model-prices.js";
import { registerAdminPackageRoutes } from "./admin-packages.js";
import { registerAdminCaseRoutes } from "./admin-cases.js";
import { registerAdminInviteRoutes } from "./admin-invites.js";
import { registerAdminCampaignRoutes } from "./admin-campaigns.js";
import { registerAdminRedemptionCodeRoutes } from "./admin-redemption-codes.js";
import { registerAdminAnnouncementRoutes } from "./admin-announcements.js";
import { registerAdminSettingRoutes } from "./admin-settings.js";
import { registerAdminGrowthRoutes } from "./admin-growth.js";
import { registerAdminModelEconomicsRoutes } from "./admin-model-economics.js";
import { registerAdminSkillMarketplaceRoutes } from "./admin-skill-marketplace.js";
import { registerAdminConnectorMarketplaceRoutes } from "./admin-connector-marketplace.js";
import { registerAdminSkillCatalogRoutes } from "./admin-skill-catalog.js";
import { registerAdminDesktopHealthRoutes } from "./admin-desktop-health.js";

export async function registerAdminRoutes(
  app: FastifyInstance,
  dependencies: { config: AppConfig; pool: pg.Pool; services: AppServices }
): Promise<void> {
  await registerAdminAuthRoutes(app, dependencies);
  await registerAdminUserRoutes(app, dependencies);
  await registerAdminOrderRoutes(app, dependencies);
  await registerAdminModelPriceRoutes(app, dependencies);
  await registerAdminPackageRoutes(app, dependencies);
  await registerAdminCaseRoutes(app, dependencies);
  await registerAdminInviteRoutes(app, dependencies);
  await registerAdminCampaignRoutes(app, dependencies);
  await registerAdminRedemptionCodeRoutes(app, dependencies);
  await registerAdminAnnouncementRoutes(app, dependencies);
  await registerAdminSettingRoutes(app, dependencies);
  await registerAdminGrowthRoutes(app, dependencies);
  await registerAdminModelEconomicsRoutes(app, dependencies);
  await registerAdminSkillMarketplaceRoutes(app, dependencies);
  await registerAdminConnectorMarketplaceRoutes(app, dependencies);
  await registerAdminSkillCatalogRoutes(app, dependencies);
  await registerAdminDesktopHealthRoutes(app, {
    services: dependencies.services
  });
}
