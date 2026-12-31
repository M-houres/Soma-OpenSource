import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { z } from "zod";
import type { AppServices } from "../app.js";
import { createAdminAuthHook } from "../auth-hooks.js";
import { executeAdminMutation } from "./admin-common.js";
import { AppError, parseInput } from "../lib/errors.js";
import { parsePagination } from "../lib/serialize.js";
import { parseSystemSettingValue, systemSettingKeys } from "../db/settings.js";
import type { DatabaseClient } from "../db/transaction.js";

const keySchema = z.object({ key: z.string().min(1).max(128).regex(/^[a-zA-Z0-9._-]+$/) });
const settingSchema = z.object({
  value: z.unknown(),
  description: z.string().max(1000).optional()
});
const rollbackSchema = z.object({
  versionId: z.string().uuid(),
  description: z.string().max(1000).optional()
});

function serializedSettingVersion(row: Record<string, unknown>): Record<string, unknown> {
  return {
    id: row.id,
    settingKey: row.setting_key,
    versionNo: row.version_no,
    value: row.value,
    description: row.description,
    changeType: row.change_type,
    rollbackOf: row.rollback_of,
    changedBy: row.changed_by,
    changedByEmail: row.changed_by_email ?? null,
    createdAt: row.created_at
  };
}

async function lockSettingKey(client: DatabaseClient, key: string): Promise<void> {
  await client.query("SELECT pg_advisory_xact_lock(hashtext('soma_setting:' || $1))", [key]);
}

async function appendSettingVersion(
  client: DatabaseClient,
  input: {
    key: string;
    value: unknown;
    description: string;
    changeType: "create" | "update" | "delete" | "rollback";
    changedBy: string;
    rollbackOf?: string | null;
  }
): Promise<Record<string, unknown>> {
  const next = await client.query<{ version_no: number }>(
    `SELECT COALESCE(MAX(version_no), 0) + 1 AS version_no
     FROM system_setting_versions WHERE setting_key = $1`,
    [input.key]
  );
  const result = await client.query(
    `INSERT INTO system_setting_versions (
       setting_key, version_no, value, description, change_type, rollback_of, changed_by
     ) VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7)
     RETURNING *`,
    [
      input.key,
      next.rows[0]?.version_no ?? 1,
      JSON.stringify(input.value),
      input.description,
      input.changeType,
      input.rollbackOf ?? null,
      input.changedBy
    ]
  );
  const row = result.rows[0];
  if (!row) throw new Error("System setting version insert did not return a row.");
  const admin = await client.query<{ email: string }>("SELECT email FROM admin_users WHERE id = $1", [input.changedBy]);
  return serializedSettingVersion({ ...row, changed_by_email: admin.rows[0]?.email ?? null });
}

export async function registerAdminSettingRoutes(
  app: FastifyInstance,
  dependencies: { pool: pg.Pool; services: AppServices }
): Promise<void> {
  const { pool, services } = dependencies;
  const adminAuth = createAdminAuthHook(services.adminAuthService);

  app.get("/v1/admin/settings", { preHandler: adminAuth }, async () => {
    const result = await pool.query(`SELECT * FROM system_settings ORDER BY key ASC`);
    return { items: result.rows };
  });

  app.get<{ Params: { key: string } }>("/v1/admin/settings/:key", { preHandler: adminAuth }, async (request) => {
    const params = parseInput(keySchema, request.params);
    const result = await pool.query(`SELECT * FROM system_settings WHERE key = $1`, [params.key]);
    if (!result.rows[0]) throw new AppError(404, "setting_not_found", "System setting not found.");
    return { setting: result.rows[0] };
  });

  app.get<{ Params: { key: string } }>(
    "/v1/admin/settings/:key/versions",
    { preHandler: adminAuth },
    async (request) => {
      const params = parseInput(keySchema, request.params);
      const pagination = parsePagination(request.query);
      const [count, versions] = await Promise.all([
        pool.query<{ count: string }>(
          "SELECT count(*)::text AS count FROM system_setting_versions WHERE setting_key = $1",
          [params.key]
        ),
        pool.query(
          `SELECT v.*, a.email AS changed_by_email
           FROM system_setting_versions v
           LEFT JOIN admin_users a ON a.id = v.changed_by
           WHERE v.setting_key = $1
           ORDER BY v.version_no DESC
           LIMIT $2 OFFSET $3`,
          [params.key, pagination.limit, pagination.offset]
        )
      ]);
      return {
        items: versions.rows.map(serializedSettingVersion),
        total: Number(count.rows[0]?.count ?? "0"),
        ...pagination
      };
    }
  );

  app.put<{ Params: { key: string } }>("/v1/admin/settings/:key", { preHandler: adminAuth }, async (request, reply) => {
    const params = parseInput(keySchema, request.params);
    const input = parseInput(settingSchema, request.body);
    if (input.value === undefined) throw new AppError(400, "invalid_setting", "Setting value is required.");
    const settingValue = parseSystemSettingValue(params.key, input.value);
    const response = await executeAdminMutation(request, pool, async (client) => {
      await lockSettingKey(client, params.key);
      const current = await client.query(`SELECT * FROM system_settings WHERE key = $1 FOR UPDATE`, [params.key]);
      const before = current.rows[0];
      const description = input.description ?? (before?.description as string | undefined) ?? "";
      const result = await client.query(
        `INSERT INTO system_settings (key, value, description, updated_by)
         VALUES ($1, $2::jsonb, $3, $4)
         ON CONFLICT (key) DO UPDATE
           SET value = EXCLUDED.value, description = EXCLUDED.description, updated_by = EXCLUDED.updated_by
         RETURNING *`,
        [params.key, JSON.stringify(settingValue), description, request.adminAuth!.adminId]
      );
      const version = await appendSettingVersion(client, {
        key: params.key,
        value: settingValue,
        description,
        changeType: before ? "update" : "create",
        changedBy: request.adminAuth!.adminId
      });
      return {
        statusCode: before ? 200 : 201,
        body: { setting: result.rows[0], version },
        resourceId: params.key,
        audit: {
          action: before ? "system_setting.update" : "system_setting.create",
          resourceType: "system_setting",
          resourceId: params.key,
          before: before ? { value: before.value, description: before.description } : undefined,
          after: { value: settingValue, description, versionNo: version.versionNo }
        }
      };
    });
    return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed });
  });

  app.post<{ Params: { key: string } }>(
    "/v1/admin/settings/:key/rollback",
    { preHandler: adminAuth },
    async (request, reply) => {
      const params = parseInput(keySchema, request.params);
      const input = parseInput(rollbackSchema, request.body);
      const response = await executeAdminMutation(request, pool, async (client) => {
        await lockSettingKey(client, params.key);
        const target = await client.query(
          `SELECT * FROM system_setting_versions WHERE setting_key = $1 AND id = $2`,
          [params.key, input.versionId]
        );
        const targetVersion = target.rows[0];
        if (!targetVersion) {
          throw new AppError(404, "setting_version_not_found", "System setting version not found.");
        }
        let restoredValue: unknown;
        try {
          restoredValue = parseSystemSettingValue(params.key, targetVersion.value);
        } catch (error) {
          if (error instanceof AppError) {
            throw new AppError(409, "invalid_setting_version", "The historical setting no longer matches the current schema.", error.details);
          }
          throw error;
        }
        const current = await client.query(`SELECT * FROM system_settings WHERE key = $1 FOR UPDATE`, [params.key]);
        const before = current.rows[0];
        const description =
          input.description ??
          (typeof targetVersion.description === "string" && targetVersion.description.length > 0
            ? targetVersion.description
            : (before?.description as string | undefined) ?? "");
        const result = await client.query(
          `INSERT INTO system_settings (key, value, description, updated_by)
           VALUES ($1, $2::jsonb, $3, $4)
           ON CONFLICT (key) DO UPDATE
             SET value = EXCLUDED.value, description = EXCLUDED.description, updated_by = EXCLUDED.updated_by
           RETURNING *`,
          [params.key, JSON.stringify(restoredValue), description, request.adminAuth!.adminId]
        );
        const version = await appendSettingVersion(client, {
          key: params.key,
          value: restoredValue,
          description,
          changeType: "rollback",
          rollbackOf: input.versionId,
          changedBy: request.adminAuth!.adminId
        });
        return {
          statusCode: 200,
          body: {
            setting: result.rows[0],
            version,
            restoredVersionId: input.versionId
          },
          resourceId: params.key,
          audit: {
            action: "system_setting.rollback",
            resourceType: "system_setting",
            resourceId: params.key,
            before: before ? { value: before.value, description: before.description } : undefined,
            after: { value: restoredValue, description, restoredVersionId: input.versionId, versionNo: version.versionNo }
          }
        };
      });
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed });
    }
  );

  app.delete<{ Params: { key: string } }>(
    "/v1/admin/settings/:key",
    { preHandler: adminAuth },
    async (request, reply) => {
      const params = parseInput(keySchema, request.params);
      if (systemSettingKeys.includes(params.key)) {
        throw new AppError(
          409,
          "core_setting_delete_forbidden",
          "Core Soma settings must be updated or rolled back, not deleted."
        );
      }
      const response = await executeAdminMutation(request, pool, async (client) => {
        await lockSettingKey(client, params.key);
        const result = await client.query(
          `DELETE FROM system_settings WHERE key = $1 RETURNING *`,
          [params.key]
        );
        const row = result.rows[0];
        if (!row) throw new AppError(404, "setting_not_found", "System setting not found.");
        const version = await appendSettingVersion(client, {
          key: params.key,
          value: row.value,
          description: row.description ?? "",
          changeType: "delete",
          changedBy: request.adminAuth!.adminId
        });
        return {
          statusCode: 200,
          body: { settingKey: params.key, deleted: true, version },
          resourceId: params.key,
          audit: {
            action: "system_setting.delete",
            resourceType: "system_setting",
            resourceId: params.key,
            before: { value: row.value, description: row.description },
            after: { deleted: true, versionNo: version.versionNo }
          }
        };
      });
      return reply.code(response.statusCode).send({ ...response.body, replayed: response.replayed });
    }
  );
}
