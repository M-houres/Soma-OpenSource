import type { FastifyInstance } from 'fastify'
import { createAdminAuthHook, requireSuperAdmin } from '../auth-hooks.js'
import type { AppServices } from '../app.js'

export async function registerAdminDesktopHealthRoutes(
  app: FastifyInstance,
  dependencies: { services: AppServices }
): Promise<void> {
  const adminAuth = createAdminAuthHook(dependencies.services.adminAuthService)
  app.get('/v1/admin/desktop-health', { preHandler: adminAuth }, async (request) => {
    requireSuperAdmin(request)
    return dependencies.services.desktopHealthService.metrics()
  })
}
