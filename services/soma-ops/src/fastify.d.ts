import type { AdminAuthContext, UserAuthContext } from "./types.js";

declare module "fastify" {
  interface FastifyRequest {
    rawBody?: string;
    auth?: UserAuthContext;
    adminAuth?: AdminAuthContext;
  }
}
