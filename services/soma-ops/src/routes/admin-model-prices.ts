import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import { z } from 'zod'
import type { AppServices } from '../app.js'
import { createAdminAuthHook } from '../auth-hooks.js'
import { executeAdminMutation } from './admin-common.js'
import { AppError, parseInput } from '../lib/errors.js'
import { serializedModelPrice } from '../lib/serialize.js'
import { getCommerceSettings } from '../db/settings.js'
import type { DatabaseClient } from '../db/transaction.js'

const modelPriceSchema = z.object({
  modelKey: z.string().trim().min(1).max(128),
  displayName: z.string().trim().min(1).max(128),
  inputPointsPerMillion: z.number().int().min(0).max(1_000_000_000),
  cachedInputPointsPerMillion: z.number().int().min(0).max(1_000_000_000),
  outputPointsPerMillion: z.number().int().min(0).max(1_000_000_000),
  providerInputCostMicrosPerMillion: z
    .number()
    .int()
    .min(0)
    .max(1_000_000_000)
    .nullable()
    .optional(),
  providerCachedInputCostMicrosPerMillion: z
    .number()
    .int()
    .min(0)
    .max(1_000_000_000)
    .nullable()
    .optional(),
  providerOutputCostMicrosPerMillion: z
    .number()
    .int()
    .min(0)
    .max(1_000_000_000)
    .nullable()
    .optional(),
  costMultiplierBps: z.number().int().min(10_000).max(1_000_000).default(10_000),
  isActive: z.boolean().default(true),
  effectiveAt: z.coerce.date().optional(),
  changeReason: z.string().trim().min(3).max(500).default('admin_create'),
  metadata: z.record(z.string(), z.unknown()).default({})
})

const IMMEDIATE_PRICE_EFFECT_CLOCK_SKEW_MS = 5_000

export function assertImmediateModelPriceEffectiveAt(effectiveAt: Date): void {
  if (effectiveAt.getTime() > Date.now() + IMMEDIATE_PRICE_EFFECT_CLOCK_SKEW_MS) {
    throw new AppError(
      400,
      'model_price_effective_at_must_be_immediate',
      'Model price changes take effect immediately; future effective times are not supported.',
      { effectiveAt: effectiveAt.toISOString() }
    )
  }
}

const updateModelPriceSchema = z
  .object({
    modelKey: z.string().trim().min(1).max(128).optional(),
    displayName: z.string().trim().min(1).max(128).optional(),
    inputPointsPerMillion: z.number().int().min(0).max(1_000_000_000).optional(),
    cachedInputPointsPerMillion: z.number().int().min(0).max(1_000_000_000).optional(),
    outputPointsPerMillion: z.number().int().min(0).max(1_000_000_000).optional(),
    providerInputCostMicrosPerMillion: z
      .number()
      .int()
      .min(0)
      .max(1_000_000_000)
      .nullable()
      .optional(),
    providerCachedInputCostMicrosPerMillion: z
      .number()
      .int()
      .min(0)
      .max(1_000_000_000)
      .nullable()
      .optional(),
    providerOutputCostMicrosPerMillion: z
      .number()
      .int()
      .min(0)
      .max(1_000_000_000)
      .nullable()
      .optional(),
    costMultiplierBps: z.number().int().min(10_000).max(1_000_000).optional(),
    isActive: z.boolean().optional(),
    effectiveAt: z.coerce.date().optional(),
    changeReason: z.string().trim().min(3).max(500).optional(),
    metadata: z.record(z.string(), z.unknown()).optional()
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'At least one field is required' })

function validateProviderCostRates(input: {
  providerInputCostMicrosPerMillion?: number | null
  providerCachedInputCostMicrosPerMillion?: number | null
  providerOutputCostMicrosPerMillion?: number | null
}): void {
  const values = [
    input.providerInputCostMicrosPerMillion,
    input.providerCachedInputCostMicrosPerMillion,
    input.providerOutputCostMicrosPerMillion
  ]
  const configured = values.filter((value) => value !== undefined && value !== null).length
  if (configured !== 0 && configured !== 3) {
    throw new AppError(
      400,
      'provider_cost_rates_incomplete',
      'Provider input, cached-input, and output cost rates must be set together.'
    )
  }
}

export async function registerAdminModelPriceRoutes(
  app: FastifyInstance,
  dependencies: { pool: pg.Pool; services: AppServices }
): Promise<void> {
  const { pool, services } = dependencies
  const adminAuth = createAdminAuthHook(services.adminAuthService)

  const loadModelPriceWithVersion = async (
    client: DatabaseClient,
    id: string
  ): Promise<Record<string, unknown>> => {
    const result = await client.query(
      `SELECT price.*,
              version.id AS price_version_id,
              version.revision AS price_version_revision,
              version.change_reason AS price_change_reason,
              version.changed_by AS price_changed_by,
              version.created_at AS price_version_created_at
       FROM model_prices price
       LEFT JOIN LATERAL (
         SELECT id, revision, change_reason, changed_by, created_at
         FROM model_price_versions
         WHERE model_price_id = price.id
         ORDER BY revision DESC
         LIMIT 1
       ) version ON true
       WHERE price.id = $1`,
      [id]
    )
    const row = result.rows[0]
    if (!row) throw new Error(`Model price ${id} was not found after the write.`)
    return row
  }

  const appendModelPriceVersion = async (
    client: DatabaseClient,
    row: Record<string, unknown>,
    input: { changeReason: string; adminId: string }
  ): Promise<void> => {
    const revision = await client.query<{ revision: number }>(
      `SELECT COALESCE(max(revision), 0) + 1 AS revision
       FROM model_price_versions
       WHERE model_price_id = $1`,
      [row.id]
    )
    await client.query(
      `INSERT INTO model_price_versions (
         model_price_id, revision, model_key, display_name, input_points_per_million,
         cached_input_points_per_million, output_points_per_million,
         provider_input_cost_micros_per_million, provider_cached_input_cost_micros_per_million,
         provider_output_cost_micros_per_million, cost_multiplier_bps, is_active,
         effective_at, metadata, change_reason, changed_by
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb, $15, $16
       )`,
      [
        row.id,
        revision.rows[0]?.revision ?? 1,
        row.model_key,
        row.display_name,
        row.input_points_per_million,
        row.cached_input_points_per_million,
        row.output_points_per_million,
        row.provider_input_cost_micros_per_million,
        row.provider_cached_input_cost_micros_per_million,
        row.provider_output_cost_micros_per_million,
        row.cost_multiplier_bps,
        row.is_active,
        row.effective_at,
        JSON.stringify(row.metadata ?? {}),
        input.changeReason,
        input.adminId
      ]
    )
  }

  app.get('/v1/admin/model-prices', { preHandler: adminAuth }, async () => {
    const [result, commerce] = await Promise.all([
      pool.query(
        `SELECT price.*,
                version.id AS price_version_id,
                version.revision AS price_version_revision,
                version.change_reason AS price_change_reason,
                version.changed_by AS price_changed_by,
                version.created_at AS price_version_created_at
         FROM model_prices price
         LEFT JOIN LATERAL (
           SELECT id, revision, change_reason, changed_by, created_at
           FROM model_price_versions
           WHERE model_price_id = price.id
           ORDER BY revision DESC
           LIMIT 1
         ) version ON true
         ORDER BY price.model_key ASC`
      ),
      getCommerceSettings(pool)
    ])
    return {
      items: result.rows.map((row) =>
        serializedModelPrice(row, { pointsPerYuan: commerce.pointsPerYuan })
      ),
      policy: {
        pointsPerYuan: commerce.pointsPerYuan,
        currency: commerce.currency,
        rounding: 'ceil_per_request',
        priceChangePolicy: 'append_only_version'
      }
    }
  })

  app.get<{ Params: { id: string } }>(
    '/v1/admin/model-prices/:id/versions',
    { preHandler: adminAuth },
    async (request) => {
      const params = parseInput(z.object({ id: z.string().uuid() }), request.params)
      const result = await pool.query(
        `SELECT version.*, admin.email AS changed_by_email
         FROM model_price_versions version
         LEFT JOIN admin_users admin ON admin.id = version.changed_by
         WHERE version.model_price_id = $1
         ORDER BY version.revision DESC`,
        [params.id]
      )
      return {
        items: result.rows.map((row) => ({
          id: row.id,
          modelPriceId: row.model_price_id,
          revision: row.revision,
          modelKey: row.model_key,
          displayName: row.display_name,
          inputPointsPerMillion: Number(row.input_points_per_million),
          cachedInputPointsPerMillion: Number(row.cached_input_points_per_million),
          outputPointsPerMillion: Number(row.output_points_per_million),
          providerInputCostMicrosPerMillion:
            row.provider_input_cost_micros_per_million === null
              ? null
              : Number(row.provider_input_cost_micros_per_million),
          providerCachedInputCostMicrosPerMillion:
            row.provider_cached_input_cost_micros_per_million === null
              ? null
              : Number(row.provider_cached_input_cost_micros_per_million),
          providerOutputCostMicrosPerMillion:
            row.provider_output_cost_micros_per_million === null
              ? null
              : Number(row.provider_output_cost_micros_per_million),
          costMultiplierBps: row.cost_multiplier_bps,
          isActive: row.is_active,
          effectiveAt: row.effective_at,
          changeReason: row.change_reason,
          changedBy: row.changed_by,
          changedByEmail: row.changed_by_email,
          metadata: row.metadata,
          createdAt: row.created_at
        }))
      }
    }
  )

  app.post('/v1/admin/model-prices', { preHandler: adminAuth }, async (request, reply) => {
    const input = parseInput(modelPriceSchema, request.body)
    validateProviderCostRates(input)
    if (input.effectiveAt) assertImmediateModelPriceEffectiveAt(input.effectiveAt)
    const response = await executeAdminMutation(request, pool, async (client) => {
      const adminId = request.adminAuth!.adminId
      const commerce = await getCommerceSettings(client)
      const result = await client.query(
        `INSERT INTO model_prices (
           model_key, display_name, input_points_per_million, cached_input_points_per_million,
           output_points_per_million, provider_input_cost_micros_per_million,
           provider_cached_input_cost_micros_per_million, provider_output_cost_micros_per_million,
           cost_multiplier_bps, is_active, effective_at, metadata
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, COALESCE($11, now()), $12::jsonb)
         RETURNING *`,
        [
          input.modelKey,
          input.displayName,
          input.inputPointsPerMillion,
          input.cachedInputPointsPerMillion,
          input.outputPointsPerMillion,
          input.providerInputCostMicrosPerMillion ?? null,
          input.providerCachedInputCostMicrosPerMillion ?? null,
          input.providerOutputCostMicrosPerMillion ?? null,
          input.costMultiplierBps,
          input.isActive,
          input.effectiveAt ?? null,
          JSON.stringify(input.metadata)
        ]
      )
      const inserted = result.rows[0]
      if (!inserted) throw new Error('Model price insert did not return a row.')
      await appendModelPriceVersion(client, inserted, {
        changeReason: input.changeReason,
        adminId
      })
      const row = await loadModelPriceWithVersion(client, inserted.id)
      const serialized = serializedModelPrice(row, { pointsPerYuan: commerce.pointsPerYuan })
      return {
        statusCode: 201,
        body: { modelPrice: serialized },
        resourceId: String(row.id),
        audit: {
          action: 'model_price.create',
          resourceType: 'model_price',
          resourceId: String(row.id),
          after: serialized
        }
      }
    })
    return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed })
  })

  app.patch<{ Params: { id: string } }>(
    '/v1/admin/model-prices/:id',
    { preHandler: adminAuth },
    async (request, reply) => {
      const params = parseInput(z.object({ id: z.string().uuid() }), request.params)
      const input = parseInput(updateModelPriceSchema, request.body)
      const response = await executeAdminMutation(request, pool, async (client) => {
        const adminId = request.adminAuth!.adminId
        const commerce = await getCommerceSettings(client)
        const current = await client.query(`SELECT * FROM model_prices WHERE id = $1 FOR UPDATE`, [
          params.id
        ])
        const before = current.rows[0]
        if (!before) throw new AppError(404, 'model_price_not_found', 'Model price not found.')
        const beforeWithVersion = await loadModelPriceWithVersion(client, params.id)
        const nextEffectiveAt = input.effectiveAt ?? new Date(String(before.effective_at))
        assertImmediateModelPriceEffectiveAt(nextEffectiveAt)
        const providerCostRates = {
          providerInputCostMicrosPerMillion:
            input.providerInputCostMicrosPerMillion === undefined
              ? before.provider_input_cost_micros_per_million === null
                ? null
                : Number(before.provider_input_cost_micros_per_million)
              : input.providerInputCostMicrosPerMillion,
          providerCachedInputCostMicrosPerMillion:
            input.providerCachedInputCostMicrosPerMillion === undefined
              ? before.provider_cached_input_cost_micros_per_million === null
                ? null
                : Number(before.provider_cached_input_cost_micros_per_million)
              : input.providerCachedInputCostMicrosPerMillion,
          providerOutputCostMicrosPerMillion:
            input.providerOutputCostMicrosPerMillion === undefined
              ? before.provider_output_cost_micros_per_million === null
                ? null
                : Number(before.provider_output_cost_micros_per_million)
              : input.providerOutputCostMicrosPerMillion
        }
        validateProviderCostRates(providerCostRates)
        const result = await client.query(
          `UPDATE model_prices SET
           model_key = $2, display_name = $3, input_points_per_million = $4,
           cached_input_points_per_million = $5, output_points_per_million = $6,
           provider_input_cost_micros_per_million = $7,
           provider_cached_input_cost_micros_per_million = $8,
           provider_output_cost_micros_per_million = $9,
           cost_multiplier_bps = $10, is_active = $11, effective_at = $12, metadata = $13::jsonb
         WHERE id = $1 RETURNING *`,
          [
            params.id,
            input.modelKey ?? before.model_key,
            input.displayName ?? before.display_name,
            input.inputPointsPerMillion ?? Number(before.input_points_per_million),
            input.cachedInputPointsPerMillion ?? Number(before.cached_input_points_per_million),
            input.outputPointsPerMillion ?? Number(before.output_points_per_million),
            providerCostRates.providerInputCostMicrosPerMillion,
            providerCostRates.providerCachedInputCostMicrosPerMillion,
            providerCostRates.providerOutputCostMicrosPerMillion,
            input.costMultiplierBps ?? before.cost_multiplier_bps,
            input.isActive ?? before.is_active,
            nextEffectiveAt,
            JSON.stringify(input.metadata ?? before.metadata)
          ]
        )
        const updated = result.rows[0]
        if (!updated) throw new Error('Model price update did not return a row.')
        await appendModelPriceVersion(client, updated, {
          changeReason: input.changeReason ?? 'admin_update',
          adminId
        })
        const afterWithVersion = await loadModelPriceWithVersion(client, params.id)
        const serializedBefore = serializedModelPrice(beforeWithVersion, {
          pointsPerYuan: commerce.pointsPerYuan
        })
        const serializedAfter = serializedModelPrice(afterWithVersion, {
          pointsPerYuan: commerce.pointsPerYuan
        })
        return {
          statusCode: 200,
          body: { modelPrice: serializedAfter },
          resourceId: params.id,
          audit: {
            action: 'model_price.update',
            resourceType: 'model_price',
            resourceId: params.id,
            before: serializedBefore,
            after: serializedAfter,
            metadata: {
              changeReason: input.changeReason ?? 'admin_update',
              latestVersionId: afterWithVersion?.price_version_id ?? null
            }
          }
        }
      })
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed })
    }
  )

  app.delete<{ Params: { id: string } }>(
    '/v1/admin/model-prices/:id',
    { preHandler: adminAuth },
    async (request, reply) => {
      const params = parseInput(z.object({ id: z.string().uuid() }), request.params)
      const input = parseInput(
        z.object({ changeReason: z.string().trim().min(3).max(500).optional() }),
        request.body ?? {}
      )
      const response = await executeAdminMutation(request, pool, async (client) => {
        const adminId = request.adminAuth!.adminId
        const commerce = await getCommerceSettings(client)
        const result = await client.query(
          `UPDATE model_prices SET is_active = false WHERE id = $1 RETURNING *`,
          [params.id]
        )
        const updated = result.rows[0]
        if (!updated) throw new AppError(404, 'model_price_not_found', 'Model price not found.')
        await appendModelPriceVersion(client, updated, {
          changeReason: input.changeReason ?? 'admin_deactivate',
          adminId
        })
        const row = await loadModelPriceWithVersion(client, params.id)
        return {
          statusCode: 200,
          body: {
            modelPrice: serializedModelPrice(row, { pointsPerYuan: commerce.pointsPerYuan }),
            deleted: true
          },
          resourceId: params.id,
          audit: {
            action: 'model_price.delete',
            resourceType: 'model_price',
            resourceId: params.id,
            after: { isActive: false },
            metadata: { changeReason: input.changeReason ?? 'admin_deactivate' }
          }
        }
      })
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed })
    }
  )
}
