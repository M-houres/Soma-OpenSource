import { randomBytes } from 'node:crypto'
import type { DatabaseClient } from '../db/transaction.js'
import { applyLedgerEntry, ensureCreditAccount } from '../db/ledger.js'
import { getFeatureFlags, getInviteSettings, getSiteSettings } from '../db/settings.js'
import { AppError, isUniqueViolation } from '../lib/errors.js'
import { hashPhone } from '../lib/hash.js'
import { toSafeNumber } from '../lib/money.js'

export interface InviteRedemptionResult {
  redemptionId: string
  inviteCode: string
  inviteeRewardPoints: number
  inviterRewardPoints: number
}

export interface UserInviteRecord {
  displayName: string | null
  phoneSuffix: string | null
  joinedAt: Date
}

export interface UserInviteCodeResult {
  code: string
  inviteUrl: string | null
  inviteeRewardPoints: number
  inviterRewardPoints: number
  startsAt: Date
  endsAt: Date | null
  maxRedemptions: number | null
  redeemedCount: number
  invitees: UserInviteRecord[]
  shareText: string
}

export interface PublicInviteResult {
  code: string
  inviteUrl: string | null
  inviteeRewardPoints: number
  inviterRewardPoints: number
  startsAt: Date
  endsAt: Date | null
  available: boolean
}

function inviteUrlForCode(baseUrl: string | null | undefined, code: string): string | null {
  if (!baseUrl) return null
  const url = new URL('/invite.html', baseUrl)
  url.searchParams.set('code', code)
  return url.toString()
}

async function getUserInviteRecords(
  db: DatabaseClient,
  inviteCodeId: string
): Promise<UserInviteRecord[]> {
  const result = await db.query<{
    display_name: string | null
    phone_suffix: string | null
    joined_at: Date
  }>(
    `SELECT NULLIF(btrim(u.display_name), '') AS display_name,
            NULLIF(right(regexp_replace(u.phone, '\\D', '', 'g'), 4), '') AS phone_suffix,
            r.created_at AS joined_at
     FROM invite_redemptions r
     JOIN users u ON u.id = r.invitee_user_id
     WHERE r.invite_code_id = $1
     ORDER BY r.created_at DESC
     LIMIT 50`,
    [inviteCodeId]
  )
  return result.rows.map((row) => ({
    displayName: row.display_name,
    phoneSuffix: row.phone_suffix,
    joinedAt: row.joined_at
  }))
}

interface InviteRow {
  id: string
  code: string
  inviter_user_id: string | null
  is_active: boolean
  starts_at: Date
  ends_at: Date | null
  max_redemptions: number | null
  redeemed_count: number
  new_user_only: boolean
  min_account_age_days: number
  max_redemptions_per_inviter: number | null
  stackable_with_campaigns: boolean
  invitee_reward_points: string
  inviter_reward_points: string
  created_at: Date
  db_now: Date
}

export async function redeemInviteCode(
  db: DatabaseClient,
  input: { userId: string; sessionId: string; code: string; pepper: string }
): Promise<InviteRedemptionResult> {
  const inviteSettings = await getInviteSettings(db)
  const features = await getFeatureFlags(db)
  if (!inviteSettings?.enabled || features?.invitations !== true) {
    throw new AppError(409, 'invites_disabled', 'Invitation rewards are currently disabled.')
  }
  const normalizedCode = input.code.trim().toUpperCase()
  const inviteResult = await db.query<InviteRow>(
    `SELECT id, code, inviter_user_id, is_active, starts_at, ends_at,
            max_redemptions, redeemed_count, new_user_only, min_account_age_days,
            max_redemptions_per_inviter, stackable_with_campaigns,
            invitee_reward_points, inviter_reward_points, created_at,
            now() AS db_now
     FROM invite_codes WHERE code = $1 FOR UPDATE`,
    [normalizedCode]
  )
  const invite = inviteResult.rows[0]
  if (!invite) throw new AppError(404, 'invite_not_found', 'Invite code not found.')
  if (!invite.is_active) throw new AppError(409, 'invite_inactive', 'Invite code is inactive.')
  const now = invite.db_now.getTime()
  if (invite.starts_at.getTime() > now || (invite.ends_at && invite.ends_at.getTime() <= now)) {
    throw new AppError(409, 'invite_out_of_window', 'Invite code is not currently valid.')
  }
  if (invite.max_redemptions !== null && invite.redeemed_count >= invite.max_redemptions) {
    throw new AppError(
      409,
      'invite_redemption_limit_reached',
      'Invite code has reached its redemption limit.'
    )
  }
  if (invite.inviter_user_id === input.userId) {
    throw new AppError(409, 'self_invite_forbidden', 'You cannot redeem your own invite code.')
  }

  const userResult = await db.query<{
    status: 'active' | 'banned' | 'deleted' | 'deletion_pending'
    created_at: Date
    phone: string
  }>(
    'SELECT status, created_at, phone FROM users WHERE id = $1',
    [input.userId]
  )
  if (!userResult.rows[0]) throw new AppError(404, 'user_not_found', 'User not found.')
  if (userResult.rows[0].status === 'banned')
    throw new AppError(403, 'account_banned', 'The account is banned.')
  if (userResult.rows[0].status !== 'active')
    throw new AppError(403, 'account_inactive', 'The account cannot redeem an invite code.')

  if (invite.inviter_user_id) {
    const inviter = await db.query<{ status: string }>(
      'SELECT status FROM users WHERE id = $1',
      [invite.inviter_user_id]
    )
    if (inviter.rows[0]?.status !== 'active') {
      throw new AppError(
        409,
        'invite_inviter_inactive',
        'This invite code no longer belongs to an active account.'
      )
    }
    const sharedDevice = await db.query<{ conflict: boolean }>(
      `SELECT EXISTS (
         SELECT 1
         FROM auth_sessions invitee_session
         JOIN auth_sessions inviter_session
           ON inviter_session.device_key = invitee_session.device_key
         WHERE invitee_session.id = $1
           AND invitee_session.user_id = $2
           AND inviter_session.user_id = $3
           AND invitee_session.device_key IS NOT NULL
           AND inviter_session.created_at >= now() - interval '180 days'
       ) AS conflict`,
      [input.sessionId, input.userId, invite.inviter_user_id]
    )
    if (sharedDevice.rows[0]?.conflict) {
      throw new AppError(
        409,
        'invite_device_conflict',
        'Inviter and invitee cannot redeem from the same device.'
      )
    }
  }

  const user = userResult.rows[0]
  const accountAgeDays = Math.max(0, (now - user.created_at.getTime()) / 86_400_000)
  if (invite.new_user_only && user.created_at.getTime() < invite.created_at.getTime()) {
    throw new AppError(409, 'invite_new_user_only', 'This invite code is only valid for new users.')
  }
  if (accountAgeDays < invite.min_account_age_days) {
    throw new AppError(
      409,
      'invite_account_too_new',
      'The account is too new for this invite code.'
    )
  }

  if (invite.max_redemptions_per_inviter !== null && invite.inviter_user_id) {
    const perInviter = await db.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM invite_redemptions
       WHERE inviter_user_id = $1`,
      [invite.inviter_user_id]
    )
    if (Number(perInviter.rows[0]?.count ?? '0') >= invite.max_redemptions_per_inviter) {
      throw new AppError(
        409,
        'invite_inviter_limit_reached',
        'The inviter has reached the configured limit.'
      )
    }
  }

  if (!invite.stackable_with_campaigns) {
    const campaign = await db.query(
      `SELECT 1 FROM campaign_rewards cr
       JOIN campaigns c ON c.id = cr.campaign_id
       WHERE cr.user_id = $1 AND c.status = 'active'
         AND c.starts_at <= now() AND c.ends_at > now()
       LIMIT 1`,
      [input.userId]
    )
    if (campaign.rowCount === 1) {
      throw new AppError(
        409,
        'invite_campaign_conflict',
        'This invite cannot be combined with an active campaign.'
      )
    }
  }

  const inviteePhoneHash = hashPhone(input.pepper, userResult.rows[0].phone)
  const existing = await db.query<{ id: string }>(
    `SELECT id FROM invite_redemptions
     WHERE invitee_user_id = $1 OR invitee_phone_hash = $2
     LIMIT 1`,
    [input.userId, inviteePhoneHash]
  )
  if (existing.rowCount === 1) {
    throw new AppError(
      409,
      'invite_already_redeemed',
      'This user has already redeemed an invite code.'
    )
  }

  const redemptionId = crypto.randomUUID()
  const update = await db.query(
    `UPDATE invite_codes
     SET redeemed_count = redeemed_count + 1
     WHERE id = $1 AND (max_redemptions IS NULL OR redeemed_count < max_redemptions)
     RETURNING id`,
    [invite.id]
  )
  if (update.rowCount !== 1) {
    throw new AppError(
      409,
      'invite_redemption_limit_reached',
      'Invite code has reached its redemption limit.'
    )
  }

  await db.query(
    `INSERT INTO invite_redemptions (
       id, invite_code_id, invitee_user_id, inviter_user_id,
       invitee_reward_points, inviter_reward_points, invitee_phone_hash
     ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      redemptionId,
      invite.id,
      input.userId,
      invite.inviter_user_id,
      invite.invitee_reward_points,
      invite.inviter_reward_points,
      inviteePhoneHash
    ]
  )

  const inviteeReward = BigInt(invite.invitee_reward_points)
  const inviterReward = BigInt(invite.inviter_reward_points)
  await ensureCreditAccount(db, input.userId)
  if (inviteeReward > 0n) {
    await applyLedgerEntry(db, {
      userId: input.userId,
      entryType: 'invitee_reward',
      amount: inviteeReward,
      referenceType: 'invite_redemption',
      referenceId: redemptionId,
      description: `Invite reward from ${invite.code}`,
      actorType: 'system',
      metadata: { inviteCodeId: invite.id, inviteCode: invite.code }
    })
  }
  if (invite.inviter_user_id && inviterReward > 0n) {
    await ensureCreditAccount(db, invite.inviter_user_id)
    await applyLedgerEntry(db, {
      userId: invite.inviter_user_id,
      entryType: 'inviter_reward',
      amount: inviterReward,
      referenceType: 'invite_redemption',
      referenceId: redemptionId,
      description: `Inviter reward for ${invite.code}`,
      actorType: 'system',
      metadata: { inviteCodeId: invite.id, inviteCode: invite.code, inviteeUserId: input.userId }
    })
  }

  return {
    redemptionId,
    inviteCode: invite.code,
    inviteeRewardPoints: toSafeNumber(inviteeReward, 'inviteeRewardPoints'),
    inviterRewardPoints: toSafeNumber(inviterReward, 'inviterRewardPoints')
  }
}

export async function getOrCreateUserInviteCode(
  db: DatabaseClient,
  userId: string
): Promise<UserInviteCodeResult> {
  const settings = await getInviteSettings(db)
  const features = await getFeatureFlags(db)
  const site = await getSiteSettings(db)
  if (!settings?.enabled || !settings.userGeneratedEnabled || features?.invitations !== true) {
    throw new AppError(403, 'user_invites_disabled', 'User-generated invite codes are disabled.')
  }

  await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`user-invite:${userId}`])
  const existing = await db.query<{
    id: string
    code: string
    invitee_reward_points: string
    inviter_reward_points: string
    starts_at: Date
    ends_at: Date | null
    max_redemptions: number | null
    redeemed_count: number
  }>(
    `SELECT id, code, invitee_reward_points, inviter_reward_points, starts_at, ends_at,
            max_redemptions, redeemed_count
     FROM invite_codes
     WHERE inviter_user_id = $1
       AND metadata ->> 'origin' = 'user'
       AND is_active = true
       AND (ends_at IS NULL OR ends_at > now())
     ORDER BY created_at DESC
     LIMIT 1`,
    [userId]
  )
  const row = existing.rows[0]
  if (row) {
    const inviteUrl = inviteUrlForCode(site?.baseUrl, row.code)
    return {
      code: row.code,
      inviteUrl,
      inviteeRewardPoints: toSafeNumber(row.invitee_reward_points, 'inviteeRewardPoints'),
      inviterRewardPoints: toSafeNumber(row.inviter_reward_points, 'inviterRewardPoints'),
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      maxRedemptions: row.max_redemptions,
      redeemedCount: row.redeemed_count,
      invitees: await getUserInviteRecords(db, row.id),
      shareText: inviteUrl
        ? `加入 Soma，使用邀请码 ${row.code}：${inviteUrl}`
        : `加入 Soma 并使用邀请码 ${row.code}`
    }
  }

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = `SOMA${randomBytes(6).toString('hex').toUpperCase()}`
    try {
      const created = await db.query<{
        id: string
        code: string
        invitee_reward_points: string
        inviter_reward_points: string
        starts_at: Date
        ends_at: Date | null
        max_redemptions: number | null
        redeemed_count: number
      }>(
        `INSERT INTO invite_codes (
           code, inviter_user_id, is_active, starts_at, ends_at, max_redemptions,
           new_user_only, min_account_age_days, max_redemptions_per_inviter,
           stackable_with_campaigns, invitee_reward_points, inviter_reward_points, metadata
         ) VALUES (
           $1, $2, true, now(),
           CASE WHEN $3::integer IS NULL THEN NULL ELSE now() + ($3::integer || ' days')::interval END,
           $4, $5, $6, $7, $8, $9, $10, $11::jsonb
         )
         RETURNING id, code, invitee_reward_points, inviter_reward_points, starts_at, ends_at,
                   max_redemptions, redeemed_count`,
        [
          code,
          userId,
          settings.expiresInDays,
          settings.maxRedemptions,
          settings.newUserOnly,
          settings.minAccountAgeDays,
          settings.maxRedemptionsPerInviter,
          settings.stackableWithCampaigns,
          settings.inviteeRewardPoints,
          settings.inviterRewardPoints,
          JSON.stringify({ origin: 'user' })
        ]
      )
      const createdRow = created.rows[0]
      if (!createdRow) throw new Error('Invite code insert did not return a row.')
      const inviteUrl = inviteUrlForCode(site?.baseUrl, createdRow.code)
      return {
        code: createdRow.code,
        inviteUrl,
        inviteeRewardPoints: toSafeNumber(createdRow.invitee_reward_points, 'inviteeRewardPoints'),
        inviterRewardPoints: toSafeNumber(createdRow.inviter_reward_points, 'inviterRewardPoints'),
        startsAt: createdRow.starts_at,
        endsAt: createdRow.ends_at,
        maxRedemptions: createdRow.max_redemptions,
        redeemedCount: createdRow.redeemed_count,
        invitees: await getUserInviteRecords(db, createdRow.id),
        shareText: inviteUrl
          ? `加入 Soma，使用邀请码 ${createdRow.code}：${inviteUrl}`
          : `加入 Soma 并使用邀请码 ${createdRow.code}`
      }
    } catch (error) {
      if (!isUniqueViolation(error)) throw error
    }
  }
  throw new AppError(
    503,
    'invite_code_generation_failed',
    'Could not generate a unique invite code.'
  )
}

export async function getPublicInvite(
  db: DatabaseClient,
  code: string
): Promise<PublicInviteResult> {
  const normalizedCode = code.trim().toUpperCase()
  const result = await db.query<{
    code: string
    is_active: boolean
    starts_at: Date
    ends_at: Date | null
    invitee_reward_points: string
    inviter_reward_points: string
    db_now: Date
  }>(
    `SELECT code, is_active, starts_at, ends_at,
            invitee_reward_points, inviter_reward_points, now() AS db_now
     FROM invite_codes WHERE code = $1`,
    [normalizedCode]
  )
  const row = result.rows[0]
  if (!row) throw new AppError(404, 'invite_not_found', 'Invite code not found.')
  const site = await getSiteSettings(db)
  const now = row.db_now.getTime()
  return {
    code: row.code,
    inviteUrl: inviteUrlForCode(site?.baseUrl, row.code),
    inviteeRewardPoints: toSafeNumber(row.invitee_reward_points, 'inviteeRewardPoints'),
    inviterRewardPoints: toSafeNumber(row.inviter_reward_points, 'inviterRewardPoints'),
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    available:
      row.is_active &&
      row.starts_at.getTime() <= now &&
      (row.ends_at === null || row.ends_at.getTime() > now)
  }
}

export async function recordInviteVisit(
  db: DatabaseClient,
  input: {
    code: string
    visitorKeyHash: string
    ipHash: string | null
    userAgentHash: string | null
    referrer: string | null
    channel: string
  }
): Promise<{ recorded: boolean; inviteCodeId: string | null }> {
  const normalizedCode = input.code.trim().toUpperCase()
  const inviteResult = await db.query<{ id: string }>(
    'SELECT id FROM invite_codes WHERE code = $1',
    [normalizedCode]
  )
  const inviteCodeId = inviteResult.rows[0]?.id ?? null
  if (!inviteCodeId) return { recorded: false, inviteCodeId: null }

  const inserted = await db.query(
    `INSERT INTO invite_visits (
       invite_code_id, visitor_key_hash, ip_hash, user_agent_hash, referrer, channel
     ) VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (invite_code_id, visitor_key_hash) DO NOTHING`,
    [
      inviteCodeId,
      input.visitorKeyHash,
      input.ipHash,
      input.userAgentHash,
      input.referrer,
      input.channel
    ]
  )
  return { recorded: inserted.rowCount === 1, inviteCodeId }
}
