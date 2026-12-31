import type { FastifyInstance } from "fastify";
import type pg from "pg";
import type { AppServices } from "../app.js";
import { createOptionalUserAuthHook } from "../auth-hooks.js";
import { AppError } from "../lib/errors.js";
import { safeHttpUrlOrNull, safeHttpsUrlOrNull } from "../lib/safe-url.js";
import {
  announcementSettingsSchema,
  getAnnouncementSettings,
  getCustomerServiceSettings,
  getFeatureFlags,
  getResourceCatalogSettings,
  getSiteSettings
} from "../db/settings.js";
import {
  SOMA_PRIVACY_VERSION,
  SOMA_TERMS_VERSION
} from "../services/terms-service.js";

export async function registerConfigRoutes(
  app: FastifyInstance,
  dependencies: { pool: pg.Pool; services: AppServices }
): Promise<void> {
  const optionalUserAuth = createOptionalUserAuthHook(dependencies.services.authService);

  app.get("/v1/config/public", { preHandler: optionalUserAuth }, async (request) => {
    const [announcement, customerService, features, resources, site] = await Promise.all([
      getAnnouncementSettings(dependencies.pool),
      getCustomerServiceSettings(dependencies.pool),
      getFeatureFlags(dependencies.pool),
      getResourceCatalogSettings(dependencies.pool),
      getSiteSettings(dependencies.pool)
    ]);

    // Feature switches and launch policy are operationally owned. Inventing a fallback here
    // would silently grant capabilities that no operator configured, so fail closed instead.
    if (!features || !site) {
      throw new AppError(
        503,
        "public_config_not_configured",
        "Required Soma public configuration is missing."
      );
    }

    const now = Date.now();
    let userCreatedAt: Date | null = null;
    if (request.auth) {
      const user = await dependencies.pool.query<{ created_at: Date }>(
        "SELECT created_at FROM users WHERE id = $1",
        [request.auth.userId]
      );
      userCreatedAt = user.rows[0]?.created_at ?? null;
    }

    const inWindow =
      announcement?.enabled &&
      (!announcement.startsAt || Date.parse(announcement.startsAt) <= now) &&
      (!announcement.endsAt || Date.parse(announcement.endsAt) > now);
    const audienceMatches =
      announcement?.audience === "all" ||
      (announcement?.audience === "authenticated" && request.auth !== undefined) ||
      (announcement?.audience === "new_users" &&
        request.auth !== undefined &&
        userCreatedAt !== null &&
        now - userCreatedAt.getTime() <= announcement.newUserWindowDays * 86_400_000);
    const activeAnnouncement =
      inWindow && audienceMatches && announcement
        ? { ...announcement, linkUrl: safeHttpUrlOrNull(announcement.linkUrl) }
        : null;

    const publicCustomerService = customerService
      ? {
          ...customerService,
          helpUrl: safeHttpUrlOrNull(customerService.helpUrl),
          wechatGroupQrUrl: safeHttpsUrlOrNull(customerService.wechatGroupQrUrl)
        }
      : customerService;
    const publicSite = {
      ...site,
      baseUrl: safeHttpUrlOrNull(site.baseUrl),
      downloadUrl: safeHttpUrlOrNull(site.downloadUrl),
      docsUrl: safeHttpUrlOrNull(site.docsUrl),
      termsUrl: safeHttpUrlOrNull(site.termsUrl),
      privacyUrl: safeHttpUrlOrNull(site.privacyUrl),
      refundUrl: safeHttpUrlOrNull(site.refundUrl ?? null),
      termsVersion: SOMA_TERMS_VERSION,
      privacyVersion: SOMA_PRIVACY_VERSION
    };

    return {
      announcement: activeAnnouncement,
      customerService: publicCustomerService,
      features,
      resources,
      site: publicSite
    };
  });

  // The public route is intentionally the only unauthenticated settings read.
  // It never returns trial, commerce, credentials, or arbitrary admin JSON.
  app.get("/v1/config/healthz", async () => {
    const announcement = await getAnnouncementSettings(dependencies.pool);
    return {
      settingsSchemaVersion: 2,
      newUserWindowDays: announcement?.newUserWindowDays ?? null,
      announcementSchema: announcementSettingsSchema.safeParse(announcement).success
    };
  });
}
