import type { FastifyInstance } from "fastify";
import type pg from "pg";
import type { AppServices } from "../app.js";
import { AppError } from "../lib/errors.js";

export async function registerSkillRevocationFeedRoutes(
  app: FastifyInstance,
  dependencies: { pool: pg.Pool; services: AppServices }
): Promise<void> {
  const { pool, services } = dependencies;

  for (const path of [
    "/v1/skill-marketplace/revocations.json",
    "/skill-marketplace/v1/revocations.json"
  ]) {
    app.get(path, async (request, reply) => {
      if (!services.skillRevocationService) {
        throw new AppError(
          503,
          "skill_revocation_signing_unavailable",
          "Skill revocation signing is not configured."
        );
      }
      const revision = await services.skillRevocationService.latest(pool);
      if (!revision) {
        throw new AppError(
          404,
          "skill_revocations_unpublished",
          "No revocation revision is published."
        );
      }
      const etag = `"${revision.revision}"`;
      if (request.headers["if-none-match"] === etag) {
        return reply.code(304).send();
      }
      return reply
        .header("content-type", "application/json; charset=utf-8")
        .header("cache-control", "public, max-age=60, must-revalidate")
        .header("etag", etag)
        .send(JSON.stringify(revision.document, null, 2) + "\n");
    });
  }

  for (const path of [
    "/v1/skill-marketplace/revocations.json.sig",
    "/skill-marketplace/v1/revocations.json.sig"
  ]) {
    app.get(path, async (request, reply) => {
      if (!services.skillRevocationService) {
        throw new AppError(
          503,
          "skill_revocation_signing_unavailable",
          "Skill revocation signing is not configured."
        );
      }
      const revision = await services.skillRevocationService.latest(pool);
      if (!revision) {
        throw new AppError(
          404,
          "skill_revocations_unpublished",
          "No revocation revision is published."
        );
      }
      const etag = `"${revision.revision}.sig"`;
      if (request.headers["if-none-match"] === etag) {
        return reply.code(304).send();
      }
      return reply
        .header("content-type", "application/json; charset=utf-8")
        .header("cache-control", "public, max-age=60, must-revalidate")
        .header("etag", etag)
        .send(services.skillRevocationService.signatureFor(revision));
    });
  }
}
