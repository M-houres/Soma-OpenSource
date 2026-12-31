import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import { z } from 'zod'
import type { AppServices } from '../app.js'
import { createAdminAuthHook } from '../auth-hooks.js'
import { executeAdminMutation } from './admin-common.js'
import { AppError, parseInput } from '../lib/errors.js'
import { httpUrlStringSchema } from '../lib/safe-url.js'

const announcementSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    message: z.string().trim().min(1).max(5000),
    level: z.enum(['info', 'warning', 'critical']).default('info'),
    startsAt: z.coerce.date().optional(),
    endsAt: z.coerce.date().nullable().optional(),
    dismissible: z.boolean().default(true),
    linkUrl: httpUrlStringSchema.nullable().optional(),
    audience: z.enum(['all', 'authenticated', 'new_users']).default('authenticated'),
    newUserWindowDays: z.number().int().positive().max(365).default(7),
    isActive: z.boolean().default(true)
  })
  .refine((value) => !value.startsAt || !value.endsAt || value.endsAt > value.startsAt, {
    message: 'endsAt must be later than startsAt'
  })

const updateAnnouncementSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    message: z.string().trim().min(1).max(5000).optional(),
    level: z.enum(['info', 'warning', 'critical']).optional(),
    startsAt: z.coerce.date().optional(),
    endsAt: z.coerce.date().nullable().optional(),
    dismissible: z.boolean().optional(),
    linkUrl: httpUrlStringSchema.nullable().optional(),
    audience: z.enum(['all', 'authenticated', 'new_users']).optional(),
    newUserWindowDays: z.number().int().positive().max(365).optional(),
    isActive: z.boolean().optional()
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'At least one field is required' })

export function serializedAnnouncement(row: Record<string, unknown>): Record<string, unknown> {
  return {
    id: row.id,
    title: row.title,
    message: row.message,
    level: row.level,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    dismissible: row.dismissible,
    linkUrl: row.link_url,
    audience: row.audience,
    newUserWindowDays: row.new_user_window_days,
    isActive: row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

export async function registerAdminAnnouncementRoutes(
  app: FastifyInstance,
  dependencies: { pool: pg.Pool; services: AppServices }
): Promise<void> {
  const { pool, services } = dependencies
  const adminAuth = createAdminAuthHook(services.adminAuthService)

  app.get('/v1/admin/announcements', { preHandler: adminAuth }, async () => {
    const result = await pool.query('SELECT * FROM announcements ORDER BY created_at DESC')
    return { items: result.rows.map(serializedAnnouncement) }
  })

  app.post('/v1/admin/announcements', { preHandler: adminAuth }, async (request, reply) => {
    const input = parseInput(announcementSchema, request.body)
    const response = await executeAdminMutation(request, pool, async (client) => {
      const result = await client.query(
        `INSERT INTO announcements (
           title, message, level, starts_at, ends_at, dismissible, link_url,
           audience, new_user_window_days, is_active, created_by
         ) VALUES ($1, $2, $3, COALESCE($4, now()), $5, $6, $7, $8, $9, $10, $11)
         RETURNING *`,
        [
          input.title,
          input.message,
          input.level,
          input.startsAt ?? null,
          input.endsAt ?? null,
          input.dismissible,
          input.linkUrl ?? null,
          input.audience,
          input.newUserWindowDays,
          input.isActive,
          request.adminAuth!.adminId
        ]
      )
      const row = result.rows[0]
      return {
        statusCode: 201,
        body: { announcement: serializedAnnouncement(row) },
        resourceId: row.id,
        audit: {
          action: 'announcement.create',
          resourceType: 'announcement',
          resourceId: row.id,
          after: serializedAnnouncement(row)
        }
      }
    })
    return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed })
  })

  app.patch<{ Params: { id: string } }>(
    '/v1/admin/announcements/:id',
    { preHandler: adminAuth },
    async (request, reply) => {
      const params = parseInput(z.object({ id: z.string().uuid() }), request.params)
      const input = parseInput(updateAnnouncementSchema, request.body)
      const response = await executeAdminMutation(request, pool, async (client) => {
        const current = await client.query('SELECT * FROM announcements WHERE id = $1 FOR UPDATE', [
          params.id
        ])
        const before = current.rows[0]
        if (!before) throw new AppError(404, 'announcement_not_found', 'Announcement not found.')
        const nextStarts = input.startsAt ?? before.starts_at
        const nextEnds = input.endsAt === undefined ? before.ends_at : input.endsAt
        if (nextEnds && nextEnds <= nextStarts) {
          throw new AppError(
            400,
            'invalid_announcement_window',
            'endsAt must be later than startsAt.'
          )
        }
        const nextTitle = input.title ?? before.title
        const nextMessage = input.message ?? before.message
        const nextLevel = input.level ?? before.level
        const nextLink =
          input.linkUrl === undefined ? before.link_url : input.linkUrl
        const contentChanged =
          nextTitle !== before.title ||
          nextMessage !== before.message ||
          nextLevel !== before.level ||
          nextLink !== before.link_url
        const result = await client.query(
          `UPDATE announcements SET
             title = $2, message = $3, level = $4, starts_at = $5, ends_at = $6,
             dismissible = $7, link_url = $8, audience = $9, new_user_window_days = $10,
             is_active = $11
           WHERE id = $1 RETURNING *`,
          [
            params.id,
            nextTitle,
            nextMessage,
            nextLevel,
            nextStarts,
            nextEnds,
            input.dismissible ?? before.dismissible,
            nextLink,
            input.audience ?? before.audience,
            input.newUserWindowDays ?? before.new_user_window_days,
            input.isActive ?? before.is_active
          ]
        )
        const row = result.rows[0]
        // Users dismiss an announcement by id. Once its content changes they must see it
        // again, otherwise a corrected or urgent notice stays invisible to everyone who
        // dismissed the earlier version.
        if (contentChanged) {
          await client.query('DELETE FROM announcement_dismissals WHERE announcement_id = $1', [
            params.id
          ])
        }
        return {
          statusCode: 200,
          body: { announcement: serializedAnnouncement(row) },
          resourceId: params.id,
          audit: {
            action: 'announcement.update',
            resourceType: 'announcement',
            resourceId: params.id,
            before: serializedAnnouncement(before),
            after: serializedAnnouncement(row)
          }
        }
      })
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed })
    }
  )

  app.delete<{ Params: { id: string } }>(
    '/v1/admin/announcements/:id',
    { preHandler: adminAuth },
    async (request, reply) => {
      const params = parseInput(z.object({ id: z.string().uuid() }), request.params)
      const response = await executeAdminMutation(request, pool, async (client) => {
        const result = await client.query(
          'UPDATE announcements SET is_active = false WHERE id = $1 RETURNING *',
          [params.id]
        )
        const row = result.rows[0]
        if (!row) throw new AppError(404, 'announcement_not_found', 'Announcement not found.')
        return {
          statusCode: 200,
          body: { announcement: serializedAnnouncement(row), deleted: true },
          resourceId: params.id,
          audit: {
            action: 'announcement.delete',
            resourceType: 'announcement',
            resourceId: params.id,
            after: { isActive: false }
          }
        }
      })
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed })
    }
  )
}
