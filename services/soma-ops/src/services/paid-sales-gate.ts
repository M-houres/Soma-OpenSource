import { AppError } from "../lib/errors.js";
import type { DatabaseClient } from "../db/transaction.js";
import {
  getCustomerServiceSettings,
  getPaidSalesReadiness,
  getSetting,
  siteSettingsSchema,
  supportSettingsSchema
} from "../db/settings.js";

export const paidSalesBlockerCodes = Object.freeze([
  "paid_sales_disabled",
  "operator_legal_name_missing",
  "operator_registered_address_missing",
  "refund_policy_url_missing",
  "privacy_request_url_missing",
  "disclosure_review_missing",
  "support_email_missing",
  "customer_service_channel_missing",
  "terms_url_missing",
  "privacy_url_missing"
] as const);

export type PaidSalesBlocker = (typeof paidSalesBlockerCodes)[number];

export function isPackagePaidSalesEnabled(metadata: unknown): boolean {
  return (
    typeof metadata === "object" &&
    metadata !== null &&
    !Array.isArray(metadata) &&
    (metadata as Record<string, unknown>).paidSalesEnabled === true
  );
}

export async function getPaidSalesBlockers(db: DatabaseClient): Promise<PaidSalesBlocker[]> {
  const readiness = await getPaidSalesReadiness(db);
  const support = await getSetting(db, "support", supportSettingsSchema);
  const customerService = await getCustomerServiceSettings(db);
  const site = await getSetting(db, "site", siteSettingsSchema);

  const blockers: PaidSalesBlocker[] = [];
  if (!readiness?.enabled) blockers.push("paid_sales_disabled");
  if (!readiness?.operatorLegalName) blockers.push("operator_legal_name_missing");
  if (!readiness?.operatorRegisteredAddress) blockers.push("operator_registered_address_missing");
  if (!readiness?.refundPolicyUrl) blockers.push("refund_policy_url_missing");
  if (!readiness?.privacyRequestUrl) blockers.push("privacy_request_url_missing");
  if (!readiness?.disclosureReviewedAt || !readiness.disclosureReviewedBy) {
    blockers.push("disclosure_review_missing");
  }
  if (!support?.email) blockers.push("support_email_missing");
  if (
    !customerService ||
    ![customerService.email, customerService.wechat, customerService.qq, customerService.phone].some(
      (value) => typeof value === "string" && value.trim().length > 0
    )
  ) {
    blockers.push("customer_service_channel_missing");
  }
  if (!site?.termsUrl) blockers.push("terms_url_missing");
  if (!site?.privacyUrl) blockers.push("privacy_url_missing");
  return blockers;
}

export async function assertPaidSalesReady(db: DatabaseClient): Promise<void> {
  const blockers = await getPaidSalesBlockers(db);
  if (blockers.length === 0) return;
  throw new AppError(
    503,
    "paid_sales_not_ready",
    "Paid sales are blocked until the operator identity, support, and refund disclosures are complete.",
    { blockers }
  );
}
