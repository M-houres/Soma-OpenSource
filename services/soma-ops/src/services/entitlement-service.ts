import type { DatabaseClient } from "../db/transaction.js";
import { AppError } from "../lib/errors.js";
import { assertCasePackageDeliverable } from "./case-package-delivery.js";
import type { SomaCasePackageStorage } from "./case-package-storage.js";

export type EntitlementSource = "free_claim" | "purchase" | "admin_grant" | "campaign_reward";

export interface EntitlementGrantResult {
  id: string;
  newlyGranted: boolean;
}

export async function grantCaseEntitlement(
  db: DatabaseClient,
  input: {
    userId: string;
    caseProductId: string;
    source: EntitlementSource;
    orderId?: string | null;
    metadata?: Record<string, unknown>;
  }
): Promise<EntitlementGrantResult> {
  const productResult = await db.query<{ version: string }>(
    "SELECT version FROM case_products WHERE id = $1",
    [input.caseProductId]
  );
  const caseVersion = productResult.rows[0]?.version;
  if (!caseVersion) throw new AppError(404, "case_not_found", "Case product not found.");

  const result = await db.query<{ id: string; newly_granted: boolean }>(
    `INSERT INTO case_entitlements (user_id, case_product_id, source, order_id, case_version, metadata)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)
     ON CONFLICT (user_id, case_product_id) DO UPDATE
       SET source = EXCLUDED.source,
           order_id = EXCLUDED.order_id,
           case_version = EXCLUDED.case_version,
           metadata = EXCLUDED.metadata,
           granted_at = now(),
           revoked_at = NULL,
           revoke_reason = NULL
       WHERE case_entitlements.revoked_at IS NOT NULL
     RETURNING id, true AS newly_granted`,
    [
      input.userId,
      input.caseProductId,
      input.source,
      input.orderId ?? null,
      caseVersion,
      JSON.stringify(input.metadata ?? {})
    ]
  );
  const inserted = result.rows[0];
  if (inserted) return { id: inserted.id, newlyGranted: true };

  const existing = await db.query<{ id: string }>(
    `SELECT id FROM case_entitlements
     WHERE user_id = $1 AND case_product_id = $2 AND revoked_at IS NULL`,
    [input.userId, input.caseProductId]
  );
  const row = existing.rows[0];
  if (!row) throw new AppError(409, "entitlement_conflict", "Case entitlement could not be granted.");
  return { id: row.id, newlyGranted: false };
}

export async function claimFreeCase(
  db: DatabaseClient,
  userId: string,
  caseProductId: string,
  storage: SomaCasePackageStorage | null
): Promise<{ entitlementId: string; alreadyClaimed: boolean; product: Record<string, unknown> }> {
  const productResult = await db.query<{
    id: string;
    case_id: string;
    title: string;
    slug: string;
    version: string;
    access_type: "free" | "paid";
    is_active: boolean;
    listing_status: string;
    metadata: unknown;
  }>(
    `SELECT id, case_id, title, slug, version, access_type, is_active, listing_status, metadata
       FROM case_products WHERE id = $1`,
    [caseProductId]
  );
  const product = productResult.rows[0];
  if (!product || !product.is_active || product.listing_status !== "published") {
    throw new AppError(404, "case_not_found", "Case product not found.");
  }
  if (product.access_type !== "free") {
    throw new AppError(409, "case_requires_purchase", "This case is paid and cannot be claimed for free.");
  }
  await assertCasePackageDeliverable(
    db,
    {
      id: product.id,
      case_id: product.case_id,
      version: product.version,
      metadata: product.metadata
    },
    storage,
    {
      missingArtifactCode: "case_package_unavailable",
      missingArtifactMessage: "This free case has no signed package available for delivery.",
      mismatchedHistoryCode: "case_package_unavailable",
      mismatchedHistoryMessage: "This free case package does not match its immutable signed artifact."
    }
  );

  const grant = await grantCaseEntitlement(db, {
    userId,
    caseProductId,
    source: "free_claim"
  });
  return { entitlementId: grant.id, alreadyClaimed: !grant.newlyGranted, product };
}
