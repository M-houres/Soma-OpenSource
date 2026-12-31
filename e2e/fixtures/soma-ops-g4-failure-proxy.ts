import { createServer, request as httpRequest } from 'node:http'
import type { AddressInfo } from 'node:net'

export type SomaOpsG4FailureProxy = {
  origin: string
  gatewayRequests: () => number
  completedGatewayRequests: () => number
  deterministicFailureRequests: () => number
  gatewayCalls: () => readonly SomaOpsG4GatewayCall[]
  close: () => Promise<void>
}

export type SomaOpsG4GatewayCall = Readonly<{
  callId: string | null
  purpose: 'session-details' | 'research'
  deterministicFailure: boolean
  status: number | null
}>

// Keeps the Electron journey real while routing only the deliberately failing provider call to a
// second operations instance whose upstream is deterministic. Authentication, reservations, usage
// release, and all other requests continue through the real local operations service.
const FAILURE_TRIGGER = 'SOMA_G4_UPSTREAM_FAILURE'
const SESSION_DETAILS_MARKER = 'metadata-only task'

export async function startSomaOpsG4FailureProxy(
  upstreamBaseUrl: string,
  deterministicFailureBaseUrl?: string
): Promise<SomaOpsG4FailureProxy> {
  const upstream = new URL(upstreamBaseUrl)
  let gatewayRequests = 0
  let completedGatewayRequests = 0
  let deterministicFailureRequests = 0
  const gatewayCalls: SomaOpsG4GatewayCall[] = []

  const server = createServer(async (request, response) => {
    try {
      const chunks: Buffer[] = []
      for await (const chunk of request) chunks.push(Buffer.from(chunk))
      const body = Buffer.concat(chunks)
      const headers = { ...request.headers }
      delete headers.host
      delete headers['content-length']
      delete headers['transfer-encoding']

      const path = request.url ?? '/'
      const isGatewayRequest = path.startsWith('/v1/model-gateway/chat/completions')
      const requestText = body.toString('utf8')
      const isSessionDetails = requestText.includes(SESSION_DETAILS_MARKER)
      const usesDeterministicFailure =
        deterministicFailureBaseUrl !== undefined &&
        isGatewayRequest &&
        !isSessionDetails &&
        requestText.includes(FAILURE_TRIGGER)
      const callIdHeader = request.headers['x-soma-call-id']
      const callId =
        typeof callIdHeader === 'string' && callIdHeader.length > 0 ? callIdHeader : null
      const gatewayCall: SomaOpsG4GatewayCall | undefined = isGatewayRequest
        ? {
            callId,
            purpose: isSessionDetails ? 'session-details' : 'research',
            deterministicFailure: usesDeterministicFailure,
            status: null
          }
        : undefined
      if (isGatewayRequest) {
        gatewayRequests += 1
        if (usesDeterministicFailure) deterministicFailureRequests += 1
        if (gatewayCall) gatewayCalls.push(gatewayCall)
      }

      if (body.byteLength > 0) headers['content-length'] = String(body.byteLength)
      else delete headers['content-length']

      const target = new URL(
        path,
        usesDeterministicFailure ? deterministicFailureBaseUrl! : upstream
      )
      const proxyRequest = httpRequest(
        {
          protocol: target.protocol,
          hostname: target.hostname,
          port: target.port || undefined,
          path: `${target.pathname}${target.search}`,
          method: request.method,
          headers
        },
        (proxyResponse) => {
          if (isGatewayRequest) {
            proxyResponse.once('end', () => {
              completedGatewayRequests += 1
              if (gatewayCall) {
                Reflect.set(gatewayCall, 'status', proxyResponse.statusCode ?? null)
              }
            })
          }
          response.writeHead(proxyResponse.statusCode ?? 502, proxyResponse.headers)
          proxyResponse.pipe(response)
        }
      )
      proxyRequest.on('error', (error) => {
        if (!response.headersSent) response.writeHead(502, { 'content-type': 'text/plain' })
        response.end(
          `Soma G4 upstream failure proxy could not forward the request: ${error.message}`
        )
      })
      proxyRequest.end(body)
    } catch (error) {
      if (!response.headersSent) response.writeHead(502, { 'content-type': 'text/plain' })
      response.end(error instanceof Error ? error.message : 'Soma G4 proxy failed.')
    }
  })

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => resolve())
  })
  const address = server.address() as AddressInfo

  return {
    origin: `http://127.0.0.1:${address.port}`,
    gatewayRequests: () => gatewayRequests,
    completedGatewayRequests: () => completedGatewayRequests,
    deterministicFailureRequests: () => deterministicFailureRequests,
    gatewayCalls: () => gatewayCalls.map((call) => ({ ...call })),
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve()))
      )
  }
}
