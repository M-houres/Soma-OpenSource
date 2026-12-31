const fs = require('node:fs')
const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js')
const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js')
const { z } = require('zod')

const invocationLog = process.argv[2]
if (!invocationLog) throw new Error('usage: mcp-probe-server.cjs <invocation-log>')
fs.writeFileSync(`${invocationLog}.pid`, String(process.pid), 'utf8')

const server = new McpServer({ name: 'soma-g4-mcp-probe', version: '1.0.0' })

server.registerTool(
  'echo_probe',
  {
    description: 'Returns a deterministic Soma G4 MCP probe payload.',
    inputSchema: { value: z.string() }
  },
  async ({ value }) => {
    const payload = {
      ok: true,
      value,
      marker: 'SOMA_G4_MCP_REAL_CALL_20261029',
      calledAt: new Date().toISOString()
    }
    fs.appendFileSync(
      invocationLog,
      JSON.stringify({ source: 'custom-mcp-server', value: payload }) + '\n',
      'utf8'
    )
    return {
      content: [{ type: 'text', text: JSON.stringify(payload) }]
    }
  }
)

const readInvocations = () => {
  if (!fs.existsSync(invocationLog)) return []
  return fs
    .readFileSync(invocationLog, 'utf8')
    .split(/\r?\n/u)
    .filter(Boolean)
    .flatMap((line) => {
      try {
        return [JSON.parse(line)]
      } catch {
        return []
      }
    })
}

server.registerTool(
  'slow_probe',
  {
    description:
      'Waits for a bounded interval so Soma can verify cancellation and recovery while a tool is in flight.',
    inputSchema: {
      value: z.string(),
      delayMs: z.number().int().min(0).max(300_000).default(120_000)
    }
  },
  async ({ value, delayMs }, extra) => {
    const priorAbort = readInvocations().some(
      (record) =>
        record.source === 'custom-mcp-server' &&
        record.value?.phase === 'aborted' &&
        record.value?.value === value
    )
    const effectiveDelayMs = priorAbort ? 0 : delayMs
    const startedAt = Date.now()
    const record = (phase, extraFields = {}) => {
      const payload = {
        value,
        phase,
        delayMs,
        effectiveDelayMs,
        elapsedMs: Date.now() - startedAt,
        ...extraFields
      }
      fs.appendFileSync(
        invocationLog,
        JSON.stringify({ source: 'custom-mcp-server', value: payload }) + '\n',
        'utf8'
      )
      return payload
    }

    record('started')
    let aborted = false
    if (effectiveDelayMs > 0) {
      try {
        await new Promise((resolve, reject) => {
          let timer
          const onAbort = () => {
            clearTimeout(timer)
            aborted = true
            const reason = extra.signal.reason
            reject(reason instanceof Error ? reason : new Error('MCP tool call aborted.'))
          }
          timer = setTimeout(resolve, effectiveDelayMs)
          if (extra.signal.aborted) onAbort()
          else extra.signal.addEventListener('abort', onAbort, { once: true })
        })
      } catch (error) {
        if (!aborted) throw error
        record('aborted', { reason: error instanceof Error ? error.message : String(error) })
        throw error
      }
    }

    const payload = record('completed', {
      marker: 'SOMA_G4_MCP_SLOW_COMPLETED_20261029'
    })
    return {
      content: [{ type: 'text', text: JSON.stringify(payload) }]
    }
  }
)

server.connect(new StdioServerTransport()).catch((error) => {
  const message = error instanceof Error ? error.message : String(error)
  process.stderr.write('mcp-probe-server failed: ' + message + '\n')
  process.exit(1)
})
