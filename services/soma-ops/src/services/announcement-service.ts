import type { DatabaseClient } from '../db/transaction.js'
import { AppError } from '../lib/errors.js'
import { safeHttpUrlOrNull } from '../lib/safe-url.js'

export interface AnnouncementResult {
  id: string
  title: string
  message: string
  level: 'info' | 'warning' | 'critical'
  startsAt: Date
  endsAt: Date | null
  dismissible: boolean
  linkUrl: string | null
  audience: 'all' | 'authenticated' | 'new_users'
  newUserWindowDays: number
  dismissed: boolean
  createdAt: Date
}

interface AnnouncementRow {
  id: string
  title: string
  message: string
  level: 'info' | 'warning' | 'critical'
  starts_at: Date
  ends_at: Date | null
  dismissible: boolean
  link_url: string | null
  audience: 'all' | 'authenticated' | 'new_users'
  new_user_window_days: number
  dismissed_at: Date | null
  created_at: Date
  user_created_at: Date | null
  db_now: Date
}

export async function listActiveAnnouncements(
  db: DatabaseClient,
  userId: string
): Promise<AnnouncementResult[]> {
  const result = await db.query<AnnouncementRow>(
    `SELECT a.id, a.title, a.message, a.level, a.starts_at, a.ends_at,
            a.dismissible, a.link_url, a.audience, a.new_user_window_days,
            d.dismissed_at, a.created_at, u.created_at AS user_created_at,
            now() AS db_now
     FROM announcements a
     CROSS JOIN users u
     LEFT JOIN announcement_dismissals d
       ON d.announcement_id = a.id AND d.user_id = u.id
     WHERE u.id = $1
       AND a.is_active = true
       AND a.starts_at <= now()
       AND (a.ends_at IS NULL OR a.ends_at > now())
     ORDER BY
       CASE a.level WHEN 'critical' THEN 0 WHEN 'warning' THEN 1 ELSE 2 END,
       a.starts_at DESC`,
    [userId]
  )
  const now = result.rows[0]?.db_now.getTime() ?? Date.now()
  return result.rows
    .filter((row) => {
      if (row.audience === 'all' || row.audience === 'authenticated') return true
      return (
        row.user_created_at !== null &&
        now - row.user_created_at.getTime() <= row.new_user_window_days * 86_400_000
      )
    })
    .map((row) => ({
      id: row.id,
      title: row.title,
      message: row.message,
      level: row.level,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      dismissible: row.dismissible,
      linkUrl: safeHttpUrlOrNull(row.link_url),
      audience: row.audience,
      newUserWindowDays: row.new_user_window_days,
      dismissed: row.dismissed_at !== null,
      createdAt: row.created_at
    }))
}

export async function getActiveAnnouncementVersion(
  db: DatabaseClient,
  userId: string
): Promise<string> {
  const result = await db.query<{ version: string }>(
    `SELECT md5(coalesce(string_agg(
              concat_ws(
                ':',
                a.id,
                to_char(a.updated_at AT TIME ZONE 'UTC', 'YYYYMMDDHH24MISSUS'),
                (d.dismissed_at IS NOT NULL)::int
              ),
              ',' ORDER BY a.id
            ), 'empty')) AS version
     FROM users u
     JOIN announcements a
       ON a.is_active = true
      AND a.starts_at <= now()
      AND (a.ends_at IS NULL OR a.ends_at > now())
      AND (
        a.audience IN ('all', 'authenticated')
        OR (
          a.audience = 'new_users'
          AND now() - u.created_at <= a.new_user_window_days * interval '1 day'
        )
      )
     LEFT JOIN announcement_dismissals d
       ON d.announcement_id = a.id AND d.user_id = u.id
     WHERE u.id = $1`,
    [userId]
  )
  return result.rows[0]?.version ?? 'empty'
}

export async function dismissAnnouncement(
  db: DatabaseClient,
  input: { userId: string; announcementId: string }
): Promise<{ dismissed: true; alreadyDismissed: boolean }> {
  const result = await db.query<{ dismissible: boolean }>(
    'SELECT dismissible FROM announcements WHERE id = $1',
    [input.announcementId]
  )
  const announcement = result.rows[0]
  if (!announcement) {
    throw new AppError(404, 'announcement_not_found', 'Announcement not found.')
  }
  if (!announcement.dismissible) {
    throw new AppError(
      409,
      'announcement_not_dismissible',
      'This announcement cannot be dismissed.'
    )
  }
  const inserted = await db.query(
    `INSERT INTO announcement_dismissals (announcement_id, user_id)
     VALUES ($1, $2)
     ON CONFLICT (announcement_id, user_id) DO NOTHING`,
    [input.announcementId, input.userId]
  )
  return { dismissed: true, alreadyDismissed: inserted.rowCount === 0 }
}
