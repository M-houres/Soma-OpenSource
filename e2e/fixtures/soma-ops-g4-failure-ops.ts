import { spawn, type ChildProcess } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { resolve } from 'node:path'

export type SomaOpsG4FailureOps = {
  origin: string
  triggeredRequests: () => number
  close: () => Promise<void>
}

const FAILURE_TRIGGER = 'SOMA_G4_UPSTREAM_FAILURE'
const SESSION_DETAILS_MARKER = 'metadata-only task'

const readBody = async (request: IncomingMessage): Promise<Record<string, unknown>> => {
  const chunks: Buffer[] = []
  for await (const chunk of request) chunks.push(Buffer.from(chunk))
  const text = Buffer.concat(chunks).toString('utf8')
  return text ? (JSON.parse(text) as Record<string, unknown>) : {}
}

const writeJson = (
  response: ServerResponse,
  status: number,
  body: Record<string, unknown>
): void => {
  const bytes = Buffer.from(JSON.stringify(body), 'utf8')
  response.writeHead(status, {
    'content-type': 'application/json',
    'content-length': String(bytes.byteLength)
  })
  response.end(bytes)
}

const messageText = (body: Record<string, unknown>): string => {
  if (!Array.isArray(body.messages)) return ''
  return body.messages
    .map((message) => {
      if (!message || typeof message !== 'object') return ''
      const content = Reflect.get(message, 'content')
      return typeof content === 'string' ? content : ''
    })
    .join('\n')
}

const successBody = (model: string, content: string) => ({
  id: 'chatcmpl-soma-g4-stub',
  object: 'chat.completion',
  created: Math.floor(Date.now() / 1000),
  model,
  choices: [
    {
      index: 0,
      message: { role: 'assistant', content },
      finish_reason: 'stop'
    }
  ],
  usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 }
})

const writeStream = (response: ServerResponse, model: string, content: string): void => {
  response.writeHead(200, {
    'content-type': 'text/event-stream',
    'cache-control': 'no-cache',
    connection: 'keep-alive'
  })
  const chunk = {
    id: 'chatcmpl-soma-g4-stub',
    object: 'chat.completion.chunk',
    created: Math.floor(Date.now() / 1000),
    model,
    choices: [{ index: 0, delta: { role: 'assistant', content }, finish_reason: null }]
  }
  const stop = {
    id: 'chatcmpl-soma-g4-stub',
    object: 'chat.completion.chunk',
    created: Math.floor(Date.now() / 1000),
    model,
    choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
    usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 }
  }
  response.write(`data: ${JSON.stringify(chunk)}\n\n`)
  response.write(`data: ${JSON.stringify(stop)}\n\n`)
  response.end('data: [DONE]\n\n')
}

const reservePort = async (): Promise<number> =>
  new Promise((resolvePort, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address() as AddressInfo
      server.close((error) => (error ? reject(error) : resolvePort(address.port)))
    })
  })

const waitForReady = async (origin: string, child: ChildProcess, stderr: () => string) => {
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`Deterministic Soma G4 operations service exited during startup.\n${stderr()}`)
    }
    try {
      const response = await fetch(`${origin}/healthz`)
      if (response.ok) return
    } catch {
      // The isolated service has not bound its port yet.
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 250))
  }
  throw new Error(`Deterministic Soma G4 operations service did not become ready.\n${stderr()}`)
}

const parseEnvFile = (text: string): Record<string, string> => {
  const values: Record<string, string> = {}
  for (const rawLine of text.split(/\r?\n/u)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const separator = line.indexOf('=')
    if (separator <= 0) continue
    values[line.slice(0, separator)] = line.slice(separator + 1)
  }
  return values
}

export async function startSomaOpsG4FailureOps(envFile: string): Promise<SomaOpsG4FailureOps> {
  if (!envFile) {
    throw new Error(
      'SOMA_OPS_ENV_FILE must point to the isolated Soma operations environment used by G4.'
    )
  }

  let triggeredRequests = 0
  const upstream = createServer(async (request, response) => {
    try {
      if (request.method !== 'POST' || request.url !== '/chat/completions') {
        writeJson(response, 404, { error: { message: 'Not found' } })
        return
      }
      const body = await readBody(request)
      const text = messageText(body)
      const isSessionDetails = text.includes(SESSION_DETAILS_MARKER)
      const model = typeof body.model === 'string' ? body.model : 'deepseek-flash'
      if (text.includes(FAILURE_TRIGGER) && !isSessionDetails) {
        triggeredRequests += 1
        writeJson(response, 500, {
          error: {
            message: 'Soma G4 deterministic upstream failure',
            type: 'server_error'
          }
        })
        return
      }
      const content = isSessionDetails
        ? '{"title":"SOMA G4 failure path","description":"Deterministic upstream failure validation."}'
        : text.includes('ping')
          ? 'pong'
          : 'SOMA_G4_STUB'
      if (body.stream === true) writeStream(response, model, content)
      else writeJson(response, 200, successBody(model, content))
    } catch (error) {
      writeJson(response, 500, {
        error: { message: error instanceof Error ? error.message : 'Stub failure' }
      })
    }
  })

  await new Promise<void>((resolveListen, reject) => {
    upstream.once('error', reject)
    upstream.listen(0, '127.0.0.1', () => resolveListen())
  })
  const upstreamAddress = upstream.address() as AddressInfo
  const upstreamOrigin = `http://127.0.0.1:${upstreamAddress.port}`

  const baseEnvironment = parseEnvFile(await readFile(envFile, 'utf8'))
  const port = await reservePort()
  let stderr = ''
  const child = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
    cwd: resolve(process.cwd(), 'services/soma-ops'),
    env: {
      ...baseEnvironment,
      NODE_ENV: 'test',
      HOST: '127.0.0.1',
      PORT: String(port),
      LOG_LEVEL: 'warn',
      MODEL_GATEWAY_UPSTREAM_BASE_URL: upstreamOrigin,
      MODEL_GATEWAY_UPSTREAM_API_KEY: 'soma-g4-deterministic-upstream',
      MODEL_GATEWAY_UPSTREAM_NAME: 'soma-g4-deterministic-upstream'
    },
    stdio: ['ignore', 'ignore', 'pipe'],
    windowsHide: true
  })
  child.stderr?.on('data', (chunk) => {
    stderr = `${stderr}${Buffer.from(chunk).toString('utf8')}`.slice(-8_000)
  })

  const origin = `http://127.0.0.1:${port}`
  try {
    await waitForReady(origin, child, () => stderr)
  } catch (error) {
    child.kill()
    upstream.close()
    throw error
  }

  return {
    origin,
    triggeredRequests: () => triggeredRequests,
    close: async () => {
      await new Promise<void>((resolveClose) => {
        if (child.exitCode !== null) return resolveClose()
        const timer = setTimeout(() => {
          child.kill()
          resolveClose()
        }, 5_000)
        child.once('exit', () => {
          clearTimeout(timer)
          resolveClose()
        })
        child.kill()
      })
      await new Promise<void>((resolveClose) => upstream.close(() => resolveClose()))
    }
  }
}
