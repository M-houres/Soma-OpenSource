import { randomUUID } from "node:crypto";
import type pg from "pg";
import { withTransaction, type DatabaseClient } from "../db/transaction.js";
import { applyLedgerEntry } from "../db/ledger.js";
import { AppError } from "../lib/errors.js";
import { toSafeNumber } from "../lib/money.js";
import { serializedEntitlement, serializedUserLedgerRow } from "../lib/serialize.js";
import { serializeUserOrder } from "./order-service.js";

export const SOMA_ACCOUNT_DELETION_CONFIRMATION = "DELETE_MY_SOMA_ACCOUNT";
export const SOMA_ACCOUNT_DELETION_GRACE_DAYS = 7;

const RETAINED_RECORDS = Object.freeze([
  {
    category: "orders_and_payment_events",
    purpose: "accounting, tax, dispute, chargeback and payment reconciliation"
  },
  {
    category: "credit_ledger",
    purpose: "point balance reconciliation and financial audit"
  },
  {
    category: "usage_records",
    purpose: "model cost reconciliation and billing dispute resolution"
  },
  {
    category: "case_entitlements",
    purpose: "proof of purchased or granted case access"
  },
  {
    category: "invite_and_campaign_attribution",
    purpose: "fraud prevention and reward accounting"
  },
  {
    category: "invoice_requests",
    purpose: "invoice issuance, tax compliance, accounting and dispute resolution"
  }
]);

export const SOMA_ACCOUNT_RETENTION_POLICY = Object.freeze({
  version: "2026-11-27.1",
  liveDeletion: "immediate",
  anonymizedImmediately: [
    "phone",
    "displayName",
    "sessions",
    "devices",
    "otpVerificationHistory",
    "userMetadata",
    "growthEvents",
    "campaignSubmissionEvidence",
    "campaignSubmissionScreenshots"
  ],
  retainedRecords: RETAINED_RECORDS,
  anonymizedAtFinalization: ["accountDeletionRequestNetworkMetadata"],
  backups:
    "Deleted identifiers are removed from the live database immediately. Backup copies are not mutable; operators must enforce the documented backup expiry and restore procedure so deleted identifiers cannot be re-exposed.",
  secretsExcluded: [
    "session tokens",
    "OTP codes and code hashes",
    "password hashes",
    "internal API tokens",
    "payment provider request payloads"
  ]
});

interface AccountRow {
  id: string;
  phone: string;
  status: "active" | "banned" | "deleted" | "deletion_pending";
  display_name: string | null;
  phone_verified_at: Date | null;
  last_login_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

interface DeletionRow {
  id: string;
  user_id: string;
  forfeited_points: string;
  cancelled_orders: number;
  deleted_at: Date;
}

interface DeletionRequestRow {
  id: string;
  user_id: string;
  phone_hash: string;
  order_ids: string[];
  forfeited_points: string;
  requested_at: Date;
  finalize_at: Date;
  cancelled_at: Date | null;
  finalized_at: Date | null;
  deletion_id: string | null;
}

export interface DeleteSomaAccountInput {
  userId: string;
  actorType: "user" | "admin" | "system";
  actorId?: string | null;
  reason?: string | null;
  phoneHash?: string | null;
  orderIds?: string[] | null;
}

export interface DeleteSomaAccountResult {
  deletionId: string;
  alreadyDeleted: boolean;
  deletedAt: Date;
  forfeitedPoints: number;
  cancelledOrders: number;
  retention: typeof SOMA_ACCOUNT_RETENTION_POLICY;
}

export interface SomaAccountDeletionRequestState {
  requestId: string;
  status: "pending" | "cancelled" | "finalized";
  requestedAt: string;
  finalizeAt: string;
  cancelledAt: string | null;
  finalizedAt: string | null;
  forfeitedPoints: number;
  deletionId: string | null;
  retention: typeof SOMA_ACCOUNT_RETENTION_POLICY;
}

export async function exportSomaAccountData(
  db: DatabaseClient,
  userId: string
): Promise<Record<string, unknown>> {
  const accountResult = await db.query<AccountRow>(
    `SELECT id, phone, status, display_name, phone_verified_at, last_login_at, created_at, updated_at
     FROM users WHERE id = $1`,
    [userId]
  );
  const account = accountResult.rows[0];
  if (!account) throw new AppError(404, "user_not_found", "User not found.");

  const creditResult = await db.query<{ balance: string; unit: string }>(
    "SELECT balance, unit FROM credit_accounts WHERE user_id = $1",
    [userId]
  );
  const trialResult = await db.query<{
    points_granted: string;
    points_remaining: string;
    expires_at: Date;
    eligible_model_keys: string[];
    expired_at: Date | null;
    created_at: Date;
  }>(
    `SELECT points_granted, points_remaining, expires_at, eligible_model_keys, expired_at, created_at
     FROM trial_grants WHERE user_id = $1`,
    [userId]
  );
  const ledgerResult = await db.query(
    `SELECT * FROM credit_ledger WHERE user_id = $1 ORDER BY created_at ASC, id ASC`,
    [userId]
  );
  const ordersResult = await db.query(
    `SELECT * FROM orders WHERE user_id = $1 ORDER BY created_at ASC`,
    [userId]
  );
  const entitlementsResult = await db.query(
    `SELECT e.*, p.sku, p.case_id, p.slug, p.title
     FROM case_entitlements e
     JOIN case_products p ON p.id = e.case_product_id
     WHERE e.user_id = $1
     ORDER BY e.granted_at ASC`,
    [userId]
  );
  const usageResult = await db.query(
    `SELECT id, model_key, input_tokens, cached_input_tokens, output_tokens,
            charged_points, trial_points_charged, price_snapshot, provider_request_id,
            idempotency_key, created_at
     FROM usage_records WHERE user_id = $1 ORDER BY created_at ASC`,
    [userId]
  );
  const paymentEventsResult = await db.query(
    `SELECT pe.id, pe.provider, pe.provider_event_id, pe.event_type, pe.order_id,
            pe.provider_transaction_id, pe.amount_cents, pe.processing_status, pe.received_at
     FROM payment_events pe
     JOIN orders o ON o.id = pe.order_id
     WHERE o.user_id = $1
     ORDER BY pe.received_at ASC`,
    [userId]
  );
  const inviteCodesResult = await db.query(
    `SELECT id, code, is_active, starts_at, ends_at, max_redemptions, redeemed_count,
            invitee_reward_points, inviter_reward_points, created_at
     FROM invite_codes WHERE inviter_user_id = $1 ORDER BY created_at ASC`,
    [userId]
  );
  const inviteRedemptionsResult = await db.query(
    `SELECT id, invite_code_id,
            CASE WHEN inviter_user_id = $1 THEN 'inviter' ELSE 'invitee' END AS role,
            created_at
     FROM invite_redemptions
     WHERE invitee_user_id = $1 OR inviter_user_id = $1
     ORDER BY created_at ASC`,
    [userId]
  );
  const campaignRewardsResult = await db.query(
    `SELECT r.id, c.code AS campaign_code, c.name AS campaign_name,
            r.claim_sequence, r.points_granted, r.case_product_id, r.created_at
     FROM campaign_rewards r
     JOIN campaigns c ON c.id = r.campaign_id
     WHERE r.user_id = $1
     ORDER BY r.created_at ASC`,
    [userId]
  );
  const campaignSubmissionsResult = await db.query(
    `SELECT submission.id, campaign.code AS campaign_code, campaign.name AS campaign_name,
            submission.submission_sequence, submission.status, submission.evidence_text,
            submission.proof_url, submission.risk_score, submission.risk_reasons,
            submission.review_note, submission.reviewed_at, submission.created_at,
            asset.sha256 AS screenshot_sha256
     FROM campaign_submissions submission
     JOIN campaigns campaign ON campaign.id = submission.campaign_id
     LEFT JOIN campaign_submission_assets asset ON asset.submission_id = submission.id
     WHERE submission.user_id = $1
     ORDER BY submission.created_at ASC`,
    [userId]
  );
  const devicesResult = await db.query(
    `SELECT id, platform, app_version, last_seen_at, revoked_at, created_at
     FROM devices WHERE user_id = $1 ORDER BY created_at ASC`,
    [userId]
  );

  const balance = BigInt(creditResult.rows[0]?.balance ?? "0");
  const trial = trialResult.rows[0];

  return {
    schemaVersion: "soma.account-export.v1",
    generatedAt: new Date().toISOString(),
    account: {
      id: account.id,
      phone: account.phone,
      status: account.status,
      displayName: account.display_name,
      phoneVerifiedAt: account.phone_verified_at,
      lastLoginAt: account.last_login_at,
      createdAt: account.created_at,
      updatedAt: account.updated_at
    },
    credit: {
      balance: toSafeNumber(balance, "balance"),
      unit: creditResult.rows[0]?.unit ?? "SOMA_POINTS"
    },
    trial: trial
      ? {
          pointsGranted: toSafeNumber(trial.points_granted, "trialPointsGranted"),
          pointsRemaining: toSafeNumber(trial.points_remaining, "trialPointsRemaining"),
          expiresAt: trial.expires_at,
          eligibleModelKeys: trial.eligible_model_keys,
          expiredAt: trial.expired_at,
          createdAt: trial.created_at
        }
      : null,
    ledger: ledgerResult.rows.map(serializedUserLedgerRow),
    orders: ordersResult.rows.map((row) => serializeUserOrder(row as never)),
    entitlements: entitlementsResult.rows.map(serializedEntitlement),
    usage: usageResult.rows.map((row) => ({
      id: row.id,
      modelKey: row.model_key,
      inputTokens: toSafeNumber(row.input_tokens, "inputTokens"),
      cachedInputTokens: toSafeNumber(row.cached_input_tokens, "cachedInputTokens"),
      outputTokens: toSafeNumber(row.output_tokens, "outputTokens"),
      chargedPoints: toSafeNumber(row.charged_points, "chargedPoints"),
      trialPointsCharged: toSafeNumber(row.trial_points_charged, "trialPointsCharged"),
      priceSnapshot: row.price_snapshot,
      providerRequestId: row.provider_request_id,
      idempotencyKey: row.idempotency_key,
      createdAt: row.created_at
    })),
    paymentEvents: paymentEventsResult.rows.map((row) => ({
      id: row.id,
      provider: row.provider,
      providerEventId: row.provider_event_id,
      eventType: row.event_type,
      orderId: row.order_id,
      providerTransactionId: row.provider_transaction_id,
      amountCents:
        row.amount_cents === null ? null : toSafeNumber(row.amount_cents, "paymentEventAmountCents"),
      processingStatus: row.processing_status,
      receivedAt: row.received_at
    })),
    invites: {
      codes: inviteCodesResult.rows.map((row) => ({
        id: row.id,
        code: row.code,
        isActive: row.is_active,
        startsAt: row.starts_at,
        endsAt: row.ends_at,
        maxRedemptions: row.max_redemptions,
        redeemedCount: row.redeemed_count,
        inviteeRewardPoints: toSafeNumber(row.invitee_reward_points, "inviteeRewardPoints"),
        inviterRewardPoints: toSafeNumber(row.inviter_reward_points, "inviterRewardPoints"),
        createdAt: row.created_at
      })),
      redemptions: inviteRedemptionsResult.rows.map((row) => ({
        id: row.id,
        inviteCodeId: row.invite_code_id,
        role: row.role,
        createdAt: row.created_at
      }))
    },
    campaignRewards: campaignRewardsResult.rows.map((row) => ({
      id: row.id,
      campaignCode: row.campaign_code,
      campaignName: row.campaign_name,
      claimSequence: row.claim_sequence,
      pointsGranted: toSafeNumber(row.points_granted, "campaignRewardPoints"),
      caseProductId: row.case_product_id,
      createdAt: row.created_at
    })),
    campaignSubmissions: campaignSubmissionsResult.rows.map((row) => ({
      id: row.id,
      campaignCode: row.campaign_code,
      campaignName: row.campaign_name,
      submissionSequence: row.submission_sequence,
      status: row.status,
      evidenceText: row.evidence_text,
      proofUrl: row.proof_url,
      riskScore: row.risk_score,
      riskReasons: row.risk_reasons,
      reviewNote: row.review_note,
      reviewedAt: row.reviewed_at,
      screenshotSha256: row.screenshot_sha256,
      createdAt: row.created_at
    })),
    devices: devicesResult.rows.map((row) => ({
      id: row.id,
      platform: row.platform,
      appVersion: row.app_version,
      lastSeenAt: row.last_seen_at,
      revokedAt: row.revoked_at,
      createdAt: row.created_at
    })),
    retention: SOMA_ACCOUNT_RETENTION_POLICY
  };
}

export async function deleteSomaAccount(
  db: DatabaseClient,
  input: DeleteSomaAccountInput
): Promise<DeleteSomaAccountResult> {
  const userResult = await db.query<AccountRow>(
    `SELECT id, phone, status, display_name, phone_verified_at, last_login_at, created_at, updated_at
     FROM users WHERE id = $1 FOR UPDATE`,
    [input.userId]
  );
  const user = userResult.rows[0];
  if (!user) throw new AppError(404, "user_not_found", "User not found.");

  const existingResult = await db.query<DeletionRow>(
    `SELECT id, user_id, forfeited_points, cancelled_orders, deleted_at
     FROM account_deletions WHERE user_id = $1`,
    [input.userId]
  );
  const existing = existingResult.rows[0];
  if (user.status === "deleted") {
    if (!existing) {
      throw new AppError(
        409,
        "account_deletion_incomplete",
        "The account is marked deleted but its deletion receipt is missing."
      );
    }
    return {
      deletionId: existing.id,
      alreadyDeleted: true,
      deletedAt: existing.deleted_at,
      forfeitedPoints: toSafeNumber(existing.forfeited_points, "forfeitedPoints"),
      cancelledOrders: existing.cancelled_orders,
      retention: SOMA_ACCOUNT_RETENTION_POLICY
    };
  }

  const balance = await assertSomaAccountDeletable(db, input.userId);

  const cancelled = await db.query(
    `UPDATE orders
     SET status = 'cancelled', cancelled_at = now(), updated_at = now()
     WHERE user_id = $1 AND status IN ('pending_payment', 'payment_created', 'payment_failed')`,
    [input.userId]
  );

  await db.query(
    `UPDATE trial_grants
     SET points_remaining = 0, expired_at = COALESCE(expired_at, now())
     WHERE user_id = $1`,
    [input.userId]
  );
  await db.query(
    `UPDATE usage_reservations
     SET status = 'released', released_at = now(), release_reason = 'account_deletion'
     WHERE user_id = $1 AND status = 'reserved'`,
    [input.userId]
  );
  await db.query(
    `UPDATE account_recovery_codes
     SET revoked_at = now()
     WHERE user_id = $1 AND used_at IS NULL AND revoked_at IS NULL`,
    [input.userId]
  );
  await db.query(
    `UPDATE phone_verifications
     SET consumed_at = now(), status = 'consumed'
     WHERE phone = $1 AND consumed_at IS NULL`,
    [user.phone]
  );

  const deletionId = randomUUID();
  const cancelledOrders = cancelled.rowCount ?? 0;
  await db.query(
    `INSERT INTO account_deletions (
       id, user_id, actor_type, actor_id, reason, forfeited_points, cancelled_orders, retained_data,
       phone_hash, order_ids
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10::uuid[])`,
    [
      deletionId,
      input.userId,
      input.actorType,
      input.actorId ?? null,
      input.reason ?? null,
      balance.toString(),
      cancelledOrders,
      JSON.stringify({
        policyVersion: SOMA_ACCOUNT_RETENTION_POLICY.version,
        retainedRecords: RETAINED_RECORDS
      }),
      input.phoneHash ?? null,
      input.orderIds ?? []
    ]
  );

  if (balance > 0n) {
    await applyLedgerEntry(db, {
      userId: input.userId,
      entryType: "account_deletion_forfeiture",
      amount: -balance,
      referenceType: "account_deletion",
      referenceId: deletionId,
      description: "Account deletion: unused points forfeited",
      actorType: input.actorType === "admin" ? "admin" : "user",
      actorId: input.actorId ?? null,
      metadata: { policyVersion: SOMA_ACCOUNT_RETENTION_POLICY.version }
    });
  }

  await db.query("DELETE FROM phone_verifications WHERE phone = $1", [user.phone]);
  await db.query(
    `UPDATE invite_codes SET is_active = false
     WHERE inviter_user_id = $1 AND is_active = true`,
    [input.userId]
  );
  await db.query("DELETE FROM devices WHERE user_id = $1", [input.userId]);
  await db.query("DELETE FROM auth_sessions WHERE user_id = $1", [input.userId]);
  await db.query("DELETE FROM growth_events WHERE user_id = $1", [input.userId]);
  await db.query(
    `DELETE FROM campaign_submission_assets
     WHERE submission_id IN (SELECT id FROM campaign_submissions WHERE user_id = $1)`,
    [input.userId]
  );
  await db.query(
    `UPDATE campaign_submissions
     SET status = CASE WHEN status = 'pending' THEN 'rejected' ELSE status END,
         evidence_text = '',
         proof_url = NULL,
         proof_url_hash = NULL,
         ip_hash = NULL,
         device_key_hash = NULL,
         risk_reasons = '[]'::jsonb,
         review_note = CASE WHEN status = 'pending' THEN 'Account deleted before review' ELSE review_note END,
         reviewed_at = CASE WHEN status = 'pending' THEN now() ELSE reviewed_at END
     WHERE user_id = $1`,
    [input.userId]
  );
  await db.query(
    `UPDATE account_deletion_requests
     SET requested_ip = NULL, requested_user_agent = NULL
     WHERE user_id = $1`,
    [input.userId]
  );

  await db.query(
    `UPDATE users
     SET phone = $2,
         status = 'deleted',
         display_name = NULL,
         phone_verified_at = NULL,
         last_login_at = NULL,
         banned_at = NULL,
         ban_reason = NULL,
         metadata = $3::jsonb,
         deleted_at = now()
     WHERE id = $1`,
    [
      input.userId,
      `deleted:${input.userId}`,
      JSON.stringify({
        accountDeletionId: deletionId,
        deletedAt: new Date().toISOString()
      })
    ]
  );

  return {
    deletionId,
    alreadyDeleted: false,
    deletedAt: new Date(),
    forfeitedPoints: toSafeNumber(balance, "forfeitedPoints"),
    cancelledOrders,
    retention: SOMA_ACCOUNT_RETENTION_POLICY
  };
}

async function assertSomaAccountDeletable(
  db: DatabaseClient,
  userId: string
): Promise<bigint> {
  // Lock every non-terminal reservation so a claim or settlement cannot slip
  // between the deletion check and the cleanup. New admissions also take a
  // shared lock on the user row, so the pending status becomes visible before
  // they can create another reservation.
  const reservations = await db.query<{ status: string }>(
    `SELECT status FROM usage_reservations
     WHERE user_id = $1 AND status IN ('reserved', 'in_flight', 'pending_settlement')
     ORDER BY created_at ASC, id ASC
     FOR UPDATE`,
    [userId]
  );
  if (reservations.rows.some((row) => row.status === "pending_settlement")) {
    throw new AppError(
      409,
      "account_has_pending_settlement",
      "This account has a completed model call awaiting settlement. Retry after it settles or contact support."
    );
  }
  if (reservations.rows.some((row) => row.status === "in_flight")) {
    throw new AppError(
      409,
      "account_has_active_model_call",
      "This account has a model call in progress. Retry after it completes."
    );
  }

  const accountResult = await db.query<{
    balance: string;
    outstanding_points: string;
    model_access_blocked_at: Date | null;
    model_access_block_reason: string | null;
  }>(
    `SELECT balance, outstanding_points, model_access_blocked_at, model_access_block_reason
     FROM credit_accounts WHERE user_id = $1 FOR UPDATE`,
    [userId]
  );
  const account = accountResult.rows[0];
  const outstandingPoints = BigInt(account?.outstanding_points ?? "0");
  if (
    outstandingPoints > 0n ||
    (account?.model_access_blocked_at &&
      account.model_access_block_reason !== "account_deletion_pending")
  ) {
    throw new AppError(
      409,
      "account_billing_hold",
      "This account has an outstanding refund balance. Contact support before deleting it.",
      { outstandingPoints: toSafeNumber(outstandingPoints, "outstandingPoints") }
    );
  }
  return BigInt(account?.balance ?? "0");
}

function serializeDeletionRequest(row: DeletionRequestRow): SomaAccountDeletionRequestState {
  const status = row.finalized_at
    ? "finalized"
    : row.cancelled_at
      ? "cancelled"
      : "pending";
  return {
    requestId: row.id,
    status,
    requestedAt: row.requested_at.toISOString(),
    finalizeAt: row.finalize_at.toISOString(),
    cancelledAt: row.cancelled_at?.toISOString() ?? null,
    finalizedAt: row.finalized_at?.toISOString() ?? null,
    forfeitedPoints: toSafeNumber(BigInt(row.forfeited_points), "forfeitedPoints"),
    deletionId: row.deletion_id,
    retention: SOMA_ACCOUNT_RETENTION_POLICY
  };
}

export async function getSomaAccountDeletion(
  db: DatabaseClient,
  userId: string
): Promise<SomaAccountDeletionRequestState | null> {
  const result = await db.query<DeletionRequestRow>(
    `SELECT id, user_id, phone_hash, order_ids, forfeited_points, requested_at,
            finalize_at, cancelled_at, finalized_at, deletion_id
     FROM account_deletion_requests WHERE user_id = $1`,
    [userId]
  );
  const row = result.rows[0];
  return row ? serializeDeletionRequest(row) : null;
}

export interface RequestSomaAccountDeletionInput {
  userId: string;
  phoneHash: string;
  requestedIp?: string | null;
  requestedUserAgent?: string | null;
  graceDays?: number;
  // The session that requested deletion stays valid for the grace window so
  // the user can see the scheduled date and cancel. All other sessions end.
  keepSessionId?: string | null;
}

/**
 * Starts a recoverable deletion. Sessions and devices are revoked and model
 * access is blocked immediately, but the phone, orders and entitlements stay
 * intact until the grace window ends so the user can sign back in and cancel.
 */
export async function requestSomaAccountDeletion(
  db: DatabaseClient,
  input: RequestSomaAccountDeletionInput
): Promise<SomaAccountDeletionRequestState> {
  const userResult = await db.query<AccountRow>(
    `SELECT id, phone, status, display_name, phone_verified_at, last_login_at, created_at, updated_at
     FROM users WHERE id = $1 FOR UPDATE`,
    [input.userId]
  );
  const user = userResult.rows[0];
  if (!user) throw new AppError(404, "user_not_found", "User not found.");
  if (user.status === "deleted") {
    const existing = await getSomaAccountDeletion(db, input.userId);
    if (!existing?.deletionId) {
      throw new AppError(
        409,
        "account_deletion_incomplete",
        "The account is marked deleted but its deletion receipt is missing."
      );
    }
    return existing;
  }
  if (user.status === "deletion_pending") {
    const existing = await getSomaAccountDeletion(db, input.userId);
    if (existing) return existing;
    throw new AppError(
      409,
      "account_deletion_incomplete",
      "The account is pending deletion but its request record is missing. Contact support."
    );
  }

  const balance = await assertSomaAccountDeletable(db, input.userId);
  const orders = await db.query<{ id: string }>(
    `SELECT id FROM orders WHERE user_id = $1 ORDER BY created_at ASC, id ASC`,
    [input.userId]
  );
  const orderIds = orders.rows.map((row) => row.id);
  const graceDays = Math.max(1, Math.min(input.graceDays ?? SOMA_ACCOUNT_DELETION_GRACE_DAYS, 30));
  const finalizeAt = new Date(Date.now() + graceDays * 24 * 60 * 60 * 1000);

  const request = await db.query<DeletionRequestRow>(
    `INSERT INTO account_deletion_requests (
       id, user_id, phone_hash, order_ids, forfeited_points, requested_at,
       finalize_at, requested_ip, requested_user_agent
     ) VALUES (gen_random_uuid(), $1, $2, $3::uuid[], $4, now(), $5, $6, $7)
     ON CONFLICT (user_id) DO UPDATE SET
       phone_hash = EXCLUDED.phone_hash,
       order_ids = EXCLUDED.order_ids,
       forfeited_points = EXCLUDED.forfeited_points,
       requested_at = now(),
       finalize_at = EXCLUDED.finalize_at,
       cancelled_at = NULL,
       finalized_at = NULL,
       deletion_id = NULL,
       requested_ip = EXCLUDED.requested_ip,
       requested_user_agent = EXCLUDED.requested_user_agent
     RETURNING id, user_id, phone_hash, order_ids, forfeited_points, requested_at,
               finalize_at, cancelled_at, finalized_at, deletion_id`,
    [
      input.userId,
      input.phoneHash,
      orderIds,
      balance.toString(),
      finalizeAt,
      input.requestedIp ?? null,
      input.requestedUserAgent ?? null
    ]
  );
  const row = request.rows[0];
  if (!row) throw new Error("Account deletion request insert failed.");

  await db.query(
    `UPDATE users SET status = 'deletion_pending', updated_at = now() WHERE id = $1`,
    [input.userId]
  );
  await db.query(
    `UPDATE credit_accounts
     SET model_access_blocked_at = COALESCE(model_access_blocked_at, now()),
         model_access_block_reason = COALESCE(model_access_block_reason, 'account_deletion_pending')
     WHERE user_id = $1`,
    [input.userId]
  );
  await db.query(
    `UPDATE auth_sessions SET revoked_at = now()
     WHERE user_id = $1 AND revoked_at IS NULL
       AND ($2::uuid IS NULL OR id <> $2::uuid)`,
    [input.userId, input.keepSessionId ?? null]
  );
  await db.query(
    `UPDATE devices SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`,
    [input.userId]
  );

  return serializeDeletionRequest(row);
}

export async function cancelSomaAccountDeletion(
  db: DatabaseClient,
  userId: string
): Promise<SomaAccountDeletionRequestState> {
  const userResult = await db.query<{ status: string }>(
    `SELECT status FROM users WHERE id = $1 FOR UPDATE`,
    [userId]
  );
  const user = userResult.rows[0];
  if (!user) throw new AppError(404, "user_not_found", "User not found.");
  if (user.status === "deleted") {
    throw new AppError(409, "account_deleted", "This account has already been deleted.");
  }
  const request = await db.query<DeletionRequestRow>(
    `UPDATE account_deletion_requests
     SET cancelled_at = now()
     WHERE user_id = $1 AND cancelled_at IS NULL AND finalized_at IS NULL
     RETURNING id, user_id, phone_hash, order_ids, forfeited_points, requested_at,
               finalize_at, cancelled_at, finalized_at, deletion_id`,
    [userId]
  );
  const row = request.rows[0];
  if (!row) {
    throw new AppError(409, "account_deletion_not_pending", "No deletion is pending for this account.");
  }
  await db.query(
    `UPDATE users SET status = 'active', updated_at = now() WHERE id = $1`,
    [userId]
  );
  await db.query(
    `UPDATE credit_accounts
     SET model_access_blocked_at = NULL, model_access_block_reason = NULL
     WHERE user_id = $1 AND model_access_block_reason = 'account_deletion_pending'`,
    [userId]
  );
  return serializeDeletionRequest(row);
}

/**
 * Finalizes grace-window deletions that are due. Called opportunistically from
 * login and account routes so the service does not depend on an external cron.
 */
export async function finalizeDueSomaAccountDeletions(
  pool: pg.Pool,
  options: { limit?: number } = {}
): Promise<{ finalized: number; failed: number }> {
  const limit = Math.max(1, Math.min(options.limit ?? 20, 100));
  const due = await pool.query<{ user_id: string }>(
    `SELECT user_id FROM account_deletion_requests
     WHERE cancelled_at IS NULL AND finalized_at IS NULL AND finalize_at <= now()
     ORDER BY finalize_at ASC
     LIMIT $1`,
    [limit]
  );
  let finalized = 0;
  let failed = 0;
  for (const { user_id: userId } of due.rows) {
    try {
      const didFinalize = await withTransaction(pool, async (client) => {
        const userResult = await client.query<{ status: string }>(
          `SELECT status FROM users WHERE id = $1 FOR UPDATE`,
          [userId]
        );
        if (userResult.rows[0]?.status !== "deletion_pending") return false;
        const requestResult = await client.query<DeletionRequestRow>(
          `SELECT id, user_id, phone_hash, order_ids, forfeited_points, requested_at,
                  finalize_at, cancelled_at, finalized_at, deletion_id
           FROM account_deletion_requests
           WHERE user_id = $1 AND cancelled_at IS NULL AND finalized_at IS NULL
           FOR UPDATE`,
          [userId]
        );
        const request = requestResult.rows[0];
        if (!request) return false;
        await client.query(
          `UPDATE credit_accounts
           SET model_access_blocked_at = NULL, model_access_block_reason = NULL
           WHERE user_id = $1 AND model_access_block_reason = 'account_deletion_pending'`,
          [userId]
        );
        const deletion = await deleteSomaAccount(client, {
          userId,
          actorType: "system",
          reason: "scheduled_account_deletion",
          phoneHash: request.phone_hash,
          orderIds: request.order_ids
        });
        await client.query(
          `UPDATE account_deletion_requests
           SET finalized_at = now(), deletion_id = $2
           WHERE user_id = $1`,
          [userId, deletion.deletionId]
        );
        return true;
      });
      if (didFinalize) finalized += 1;
    } catch {
      // Leave the request due so the next opportunistic pass retries it. A
      // pending settlement or billing hold must not block unrelated accounts.
      failed += 1;
    }
  }
  return { finalized, failed };
}
