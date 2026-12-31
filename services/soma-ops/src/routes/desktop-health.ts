import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { DesktopHealthService } from '../services/desktop-health-service.js'

const version = z
  .string()
  .min(1)
  .max(64)
  .regex(/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.+-]+)?$/u)
const errorCode = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-z0-9_-]+$/u)
const eventSchema = z
  .object({
    installationId: z.string().uuid(),
    attemptId: z.string().uuid(),
    eventKind: z.enum([
      'startup-ready',
      'startup-failed',
      'update-install-started',
      'update-install-confirmed',
      'update-install-failed'
    ]),
    appVersion: version,
    fromVersion: version.optional(),
    toVersion: version.optional(),
    errorCode: errorCode.optional(),
    platform: z.enum(['win32', 'darwin', 'linux']),
    arch: z.enum(['x64', 'arm64', 'ia32'])
  })
  .strict()

export async function registerDesktopHealthRoutes(
  app: FastifyInstance,
  dependencies: { service: DesktopHealthService }
): Promise<void> {
  app.post(
    '/v1/desktop/health-events',
    {
      // This anonymous endpoint has no account or IP association. Keep successful POSTs out of the
      // request log so standard ingress logging cannot become a separate telemetry store.
      logLevel: 'warn',
      config: { rateLimit: { max: 120, timeWindow: '1 minute' } }
    },
    async (request, reply) => {
      const event = eventSchema.parse(request.body)
      await dependencies.service.record(event)
      return reply.code(202).send({ accepted: true })
    }
  )
}
