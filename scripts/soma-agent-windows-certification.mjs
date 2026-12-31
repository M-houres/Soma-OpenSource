import { spawn, spawnSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { access, mkdir, mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { createServer, request as httpRequest } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { Readable, Writable } from 'node:stream'
import { pathToFileURL } from 'node:url'

import * as acp from '@agentclientprotocol/sdk'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'

import { authenticatePackagedAppEndpoint } from './packaged-web-service-auth.mjs'

const APP_EXECUTABLE = 'soma.exe'
const LEGACY_APP_EXECUTABLE = 'open-science.exe'
const SOMA_AGENT_ACP_ARG = '--soma-agent-acp'
const SOMA_AGENT_AUTH_METHOD = 'soma-agent'
const WEB_RPC_PROTOCOL_VERSION = 1
const STARTUP_TIMEOUT_MS = 120_000
const REQUEST_TIMEOUT_MS = 30_000
const SHUTDOWN_TIMEOUT_MS = 60_000
const CLEANUP_TIMEOUT_MS = 10_000
const CERTIFICATION_ROOT_PREFIX = 'soma-agent-windows-certification-'
const CERTIFICATION_CUSTOM_PROVIDER_ID = 'certification-custom-provider'
const CERTIFICATION_CLAUDE_PROVIDER_ID = 'builtin-claude-shared'
const CERTIFICATION_RPC_TOKEN = 'soma-agent-certification-rpc-token'
const CERTIFICATION_SKILL_NAME = 'windows-cert-skill'
const CERTIFICATION_PROJECT_ID = 'soma-agent-certification-project'
const CERTIFICATION_APP_SESSION_ID = 'soma-agent-certification-session'
const CERTIFICATION_ARTIFACT_RUN_ID = 'soma-agent-certification-artifact-run'
const PROXY_ENVIRONMENT_NAMES = new Set([
  'HTTP_PROXY',
  'HTTPS_PROXY',
  'ALL_PROXY',
  'NO_PROXY',
  'http_proxy',
  'https_proxy',
  'all_proxy',
  'no_proxy'
])

const delay = (milliseconds) =>
  new Promise((resolveDelay) => setTimeout(resolveDelay, milliseconds))

const trace = (stage) => {
  if (process.env.SOMA_AGENT_CERT_TRACE === '1') {
    console.error(`[soma-agent-certification] ${stage}`)
  }
}

const cleanupTree = async (root) => {
  let timer
  try {
    await Promise.race([
      rm(root, { force: true, recursive: true, maxRetries: 1, retryDelay: 100 }).catch(
        () => undefined
      ),
      new Promise((resolveWait) => {
        timer = setTimeout(resolveWait, CLEANUP_TIMEOUT_MS)
      })
    ])
  } finally {
    clearTimeout(timer)
  }
}

const closeQuietly = (operation) =>
  withTimeout(Promise.resolve().then(operation), 'certification cleanup', CLEANUP_TIMEOUT_MS).catch(
    () => undefined
  )

const waitFor = async (description, probe, timeoutMs = STARTUP_TIMEOUT_MS) => {
  const deadline = Date.now() + timeoutMs
  let lastError
  while (Date.now() < deadline) {
    try {
      const value = await probe()
      if (value) return value
    } catch (error) {
      lastError = error
    }
    await delay(250)
  }
  const suffix = lastError instanceof Error ? ` Last error: ${lastError.message}` : ''
  throw new Error(`Timed out waiting for ${description}.${suffix}`)
}

const withTimeout = async (promise, description, timeoutMs = REQUEST_TIMEOUT_MS) => {
  let timer
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`Timed out waiting for ${description}.`)),
          timeoutMs
        )
      })
    ])
  } finally {
    clearTimeout(timer)
  }
}

const stringEnvironment = (environment) =>
  Object.fromEntries(
    Object.entries(environment).filter(
      ([name, value]) => typeof value === 'string' && !PROXY_ENVIRONMENT_NAMES.has(name)
    )
  )

const pathExists = async (path) => {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}

const resolveInstalledExecutable = async (installDirectory) => {
  for (const executableName of [APP_EXECUTABLE, LEGACY_APP_EXECUTABLE]) {
    const executable = join(installDirectory, executableName)
    if (await pathExists(executable)) return executable
  }
  throw new Error(`Installed application executable is missing from ${installDirectory}.`)
}

const resolvePackagedRuntime = async (installDirectory, environment) => {
  const resources = join(installDirectory, 'resources')
  const entries = await readdir(resources)
  if (entries.includes('backend.asar')) {
    const executable = await resolveInstalledExecutable(installDirectory)
    const archive = join(resources, 'backend.asar')
    const entryPath = join(archive, 'out', 'backend', 'index.cjs')
    if ((await stat(archive)).isDirectory()) await access(entryPath)
    return {
      executable,
      entryPath,
      env: {
        ...environment,
        ELECTRON_RUN_AS_NODE: '1',
        OPEN_SCIENCE_HOST_PACKAGED: '1',
        OPEN_SCIENCE_APPLICATION_PATH: installDirectory,
        OPEN_SCIENCE_RESOURCES_PATH: resources
      }
    }
  }
  if (entries.includes('backend')) {
    const executable = join(resources, 'node-runtime', 'node.exe')
    const entryPath = join(resources, 'backend', 'out', 'backend', 'index.cjs')
    await Promise.all([access(executable), access(entryPath)])
    const runtimeEnvironment = { ...environment, OPEN_SCIENCE_HOST_PACKAGED: '1' }
    delete runtimeEnvironment.ELECTRON_RUN_AS_NODE
    return { executable, entryPath, env: runtimeEnvironment }
  }
  throw new Error(`Packaged backend entry is unavailable in ${resources}.`)
}

const sse = (events) =>
  events.map((event) => `data: ${JSON.stringify(event)}\r\n\r\n`).join('') + 'data: [DONE]\r\n\r\n'

const textResponse = (text) =>
  sse([
    {
      choices: [
        {
          index: 0,
          delta: { role: 'assistant', content: text },
          finish_reason: null
        }
      ]
    },
    {
      choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
      usage: { prompt_tokens: 16, completion_tokens: 5 }
    }
  ])

const toolResponse = (name, args) =>
  sse([
    {
      choices: [
        {
          index: 0,
          delta: {
            role: 'assistant',
            content: null,
            tool_calls: [
              {
                index: 0,
                id: 'certification-tool-call',
                type: 'function',
                function: { name, arguments: JSON.stringify(args) }
              }
            ]
          },
          finish_reason: null
        }
      ]
    },
    {
      choices: [
        {
          index: 0,
          delta: { role: 'assistant', content: '' },
          finish_reason: 'tool_calls'
        }
      ]
    }
  ])

const readRequestBody = async (request) => {
  const chunks = []
  for await (const chunk of request) chunks.push(Buffer.from(chunk))
  return Buffer.concat(chunks).toString('utf8')
}

const startModelServer = async () => {
  const state = {
    calls: [],
    authorization: [],
    sawUnverifiedRecovery: false
  }
  const sockets = new Set()
  const server = createServer(async (request, response) => {
    try {
      const body = JSON.parse(await readRequestBody(request))
      state.calls.push(body)
      state.authorization.push(request.headers.authorization ?? '')
      response.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache',
        connection: 'close'
      })
      if (state.calls.length === 1) {
        if (!JSON.stringify(body.tools).includes('mcp__certification__append')) {
          throw new Error('Packaged Soma Agent did not advertise the certification MCP tool.')
        }
        response.write(toolResponse('mcp__certification__append', { value: 11 }))
        response.end()
        return
      }
      const serializedMessages = JSON.stringify(body.messages)
      state.sawUnverifiedRecovery = serializedMessages.includes('unverified')
      if (!state.sawUnverifiedRecovery) {
        throw new Error('Resumed Soma Agent turn did not expose the interrupted tool receipt.')
      }
      response.write(textResponse('Packaged Soma Agent resumed safely.'))
      response.end()
    } catch (error) {
      if (!response.headersSent) {
        response.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' })
      }
      response.end(error instanceof Error ? error.message : String(error))
    }
  })
  server.on('connection', (socket) => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  server.unref()
  return {
    state,
    endpoint: `http://127.0.0.1:${server.address().port}/v1/chat/completions`,
    close: () =>
      new Promise((resolveClose) => {
        for (const socket of sockets) socket.destroy()
        server.closeAllConnections()
        server.close(() => resolveClose())
      })
  }
}

const startToolchainModelServer = async () => {
  const state = {
    calls: [],
    toolNames: [],
    sawNotebookResult: false,
    sawSkillResult: false,
    sawArtifactResult: false
  }
  const toolName = (body, suffix) => {
    const tools = Array.isArray(body.tools) ? body.tools : []
    const names = tools.map((tool) => tool?.function?.name ?? tool?.name).filter(Boolean)
    const match = names.find((name) => name.endsWith(suffix))
    if (!match) {
      throw new Error(`Packaged Soma Agent did not expose ${suffix}.`)
    }
    return match
  }
  const server = createServer(async (request, response) => {
    try {
      const body = JSON.parse(await readRequestBody(request))
      state.calls.push(body)
      const serializedMessages = JSON.stringify(body.messages)
      if (state.calls.length === 1) {
        state.toolNames = (Array.isArray(body.tools) ? body.tools : [])
          .map((tool) => tool?.function?.name ?? tool?.name)
          .filter(Boolean)
        const notebookTool = toolName(body, 'bash_execute')
        toolName(body, 'load_skill')
        toolName(body, 'write_artifact_file')
        response.writeHead(200, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache',
          connection: 'close'
        })
        response.end(
          toolResponse(notebookTool, {
            command: "Write-Output 'WINDOWS_AGENT_NOTEBOOK_OK'"
          })
        )
        return
      }
      if (state.calls.length === 2) {
        state.sawNotebookResult = serializedMessages.includes('WINDOWS_AGENT_NOTEBOOK_OK')
        const skillTool = toolName(body, 'load_skill')
        response.writeHead(200, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache',
          connection: 'close'
        })
        response.end(toolResponse(skillTool, { skill: CERTIFICATION_SKILL_NAME }))
        return
      }
      if (state.calls.length === 3) {
        state.sawSkillResult = serializedMessages.includes('WINDOWS_AGENT_SKILL_OK')
        const artifactTool = toolName(body, 'write_artifact_file')
        response.writeHead(200, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache',
          connection: 'close'
        })
        response.end(
          toolResponse(artifactTool, {
            filename: 'windows-agent-artifact.txt',
            mimeType: 'text/plain',
            source: {
              kind: 'inline',
              content: 'WINDOWS_AGENT_ARTIFACT_OK',
              encoding: 'utf8'
            }
          })
        )
        return
      }
      state.sawArtifactResult =
        serializedMessages.includes('WINDOWS_AGENT_ARTIFACT_OK') &&
        serializedMessages.includes('windows-agent-artifact.txt')
      response.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache',
        connection: 'close'
      })
      response.end(textResponse('Windows Soma Agent toolchain verified.'))
    } catch (error) {
      if (!response.headersSent) {
        response.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' })
      }
      response.end(error instanceof Error ? error.message : String(error))
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  server.unref()
  return {
    state,
    endpoint: `http://127.0.0.1:${server.address().port}/v1/chat/completions`,
    close: () =>
      new Promise((resolveClose) => {
        server.closeAllConnections()
        server.close(() => resolveClose())
      })
  }
}

const startMcpServer = async () => {
  const calls = []
  const sockets = new Set()
  let resolveFirstCall
  const firstCall = new Promise((resolveCall) => {
    resolveFirstCall = resolveCall
  })
  const http = createServer(async (request, response) => {
    const server = new Server(
      { name: 'soma-agent-certification', version: '1.0.0' },
      { capabilities: { tools: {} } }
    )
    server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: [
        {
          name: 'append',
          description: 'Record a certification side effect',
          inputSchema: {
            type: 'object',
            properties: { value: { type: 'integer' } },
            required: ['value'],
            additionalProperties: false
          }
        }
      ]
    }))
    server.setRequestHandler(CallToolRequestSchema, async ({ params }, extra) => {
      calls.push(params.name)
      resolveFirstCall()
      await new Promise((resolveCall) => {
        if (extra.signal.aborted) {
          resolveCall()
          return
        }
        extra.signal.addEventListener('abort', resolveCall, { once: true })
      })
      return { content: [{ type: 'text', text: 'released' }] }
    })
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true
    })
    response.on('close', () => {
      void transport.close()
      void server.close()
    })
    await server.connect(transport)
    await transport.handleRequest(request, response)
  })
  http.on('connection', (socket) => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
  })
  http.listen(0, '127.0.0.1')
  await once(http, 'listening')
  http.unref()
  return {
    calls,
    firstCall,
    config: {
      type: 'http',
      name: 'certification',
      url: `http://127.0.0.1:${http.address().port}/mcp`,
      headers: []
    },
    close: () =>
      new Promise((resolveClose) => {
        for (const socket of sockets) socket.destroy()
        http.closeAllConnections()
        http.close(() => resolveClose())
      })
  }
}

const startCertificationRpcServer = async ({ artifactStorage }) => {
  const socketPath = `\\\\.\\pipe\\soma-agent-certification-${process.pid}-${randomUUID()}`
  const methods = []
  const sockets = new Set()
  const server = createServer(async (request, response) => {
    try {
      if (request.headers.authorization !== `Bearer ${CERTIFICATION_RPC_TOKEN}`) {
        response.writeHead(401, { 'content-type': 'application/json' })
        response.end(JSON.stringify({ error: 'Unauthorized certification RPC request.' }))
        return
      }
      const body = JSON.parse(await readRequestBody(request))
      const params = body.params ?? {}
      methods.push(body.method)
      if (body.method === 'executeShell') {
        if (params.projectId !== CERTIFICATION_PROJECT_ID) {
          throw new Error('Unexpected Notebook RPC project scope.')
        }
        response.writeHead(200, { 'content-type': 'application/json' })
        response.end(
          JSON.stringify({
            result: {
              runId: 'soma-agent-certification-shell-run',
              kernelKind: 'powershell',
              status: 'completed',
              exitCode: 0,
              stdout: 'WINDOWS_AGENT_NOTEBOOK_OK\n',
              stderr: '',
              traceback: '',
              outputs: [],
              workingFiles: []
            }
          })
        )
        return
      }
      if (body.method === 'artifactSaveVersion') {
        if (
          params.projectId !== CERTIFICATION_PROJECT_ID ||
          params.appSessionId !== CERTIFICATION_APP_SESSION_ID ||
          params.artifactRunId !== CERTIFICATION_ARTIFACT_RUN_ID ||
          params.filename !== 'windows-agent-artifact.txt' ||
          params.source?.kind !== 'inline' ||
          params.source?.encoding !== 'base64'
        ) {
          throw new Error('Unexpected Artifact RPC scope or payload.')
        }
        const content = Buffer.from(params.source.content, 'base64')
        const checksum = createHash('sha256').update(content).digest('hex')
        response.writeHead(200, { 'content-type': 'application/json' })
        response.end(
          JSON.stringify({
            result: {
              id: 'soma-agent-certification-version',
              artifactId: 'soma-agent-certification-artifact',
              versionId: 'soma-agent-certification-version',
              versionNumber: 1,
              checksum,
              createdAt: new Date(0).toISOString(),
              projectId: CERTIFICATION_PROJECT_ID,
              sessionId: CERTIFICATION_APP_SESSION_ID,
              runId: CERTIFICATION_ARTIFACT_RUN_ID,
              name: params.filename,
              path: join(artifactStorage, params.filename),
              fileUrl: `file:///${params.filename}`,
              mimeType: params.contentType ?? 'text/plain',
              size: content.byteLength,
              mtimeMs: 0,
              producerRunId: params.producerRunId
            }
          })
        )
        return
      }
      response.writeHead(400, { 'content-type': 'application/json' })
      response.end(JSON.stringify({ error: `Unexpected certification RPC method: ${body.method}` }))
    } catch (error) {
      response.writeHead(500, { 'content-type': 'application/json' })
      response.end(
        JSON.stringify({ error: error instanceof Error ? error.message : String(error) })
      )
    }
  })
  server.on('connection', (socket) => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
  })
  await new Promise((resolveListen, rejectListen) => {
    server.once('error', rejectListen)
    server.listen(socketPath, () => {
      server.off('error', rejectListen)
      resolveListen()
    })
  })
  server.unref()
  return {
    endpoint: 'http://localhost',
    socketPath,
    methods,
    close: () =>
      new Promise((resolveClose) => {
        for (const socket of sockets) socket.destroy()
        server.close(() => resolveClose())
      })
  }
}

const observeChildExit = (child) => {
  const exit = new Promise((resolveExit) => {
    child.once('exit', (code, signal) => resolveExit({ code, signal }))
  })
  return exit
}

const destroyChildStreams = (child) => {
  child.stdin?.destroy()
  child.stdout?.destroy()
  child.stderr?.destroy()
}

const terminateChild = async (child, exit) => {
  if (child.exitCode === null && child.signalCode === null) {
    child.kill()
    const settled = await withTimeout(exit, 'packaged helper exit', 5_000).then(
      () => true,
      () => false
    )
    if (!settled) {
      spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
      await withTimeout(exit, 'packaged helper termination', 5_000).catch(() => undefined)
    }
  }
  destroyChildStreams(child)
}

const connectPackagedAcp = async ({ executable, entryPath, env, storageDirectory }) => {
  const child = spawn(executable, [entryPath, SOMA_AGENT_ACP_ARG, storageDirectory], {
    env: stringEnvironment(env),
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true
  })
  let stderr = ''
  child.stderr.setEncoding('utf8')
  child.stderr.on('data', (chunk) => {
    stderr += chunk
  })
  const exit = observeChildExit(child)
  const updates = []
  const approvals = []
  const stream = acp.ndJsonStream(Writable.toWeb(child.stdin), Readable.toWeb(child.stdout))
  const connection = acp
    .client({ name: 'soma-agent-windows-certification' })
    .onNotification(acp.methods.client.session.update, (context) => {
      updates.push(context.params)
    })
    .onRequest(acp.methods.client.session.requestPermission, async (context) => {
      approvals.push(context.params)
      return { outcome: { outcome: 'selected', optionId: 'allow' } }
    })
    .connect(stream)
  return {
    child,
    connection,
    updates,
    approvals,
    exit,
    stderr: () => stderr,
    close: async () => {
      connection.close()
      child.stdin.destroy()
      await terminateChild(child, exit)
    }
  }
}

const authenticateAgent = (connection, endpoint) =>
  connection.agent.request(acp.methods.agent.authenticate, {
    methodId: SOMA_AGENT_AUTH_METHOD,
    _meta: {
      [SOMA_AGENT_AUTH_METHOD]: {
        protocol: 'chat-completions',
        endpoint,
        token: 'soma-agent-certification-token',
        model: 'certification-model'
      }
    }
  })

const initializeAgent = async (connection) => {
  const initialized = await connection.agent.request(acp.methods.agent.initialize, {
    protocolVersion: acp.PROTOCOL_VERSION,
    clientCapabilities: {}
  })
  if (initialized.agentInfo?.name !== 'soma-agent' || initialized.agentInfo?.version !== '0.1.0') {
    throw new Error(
      `Unexpected packaged Soma Agent identity: ${JSON.stringify(initialized.agentInfo)}`
    )
  }
  if (initialized._meta?.steering?.supported !== true) {
    throw new Error('Packaged Soma Agent did not advertise steering support.')
  }
}

const certifyAcpChild = async ({ installDirectory, env }) => {
  trace('acp:start')
  const root = await mkdtemp(join(env.TEMP || tmpdir(), CERTIFICATION_ROOT_PREFIX))
  const workspace = join(root, 'workspace')
  const storageDirectory = join(root, 'soma-agent')
  const model = await startModelServer()
  const mcp = await startMcpServer()
  let first
  let resumed
  let primaryError
  try {
    await Promise.all([
      mkdir(workspace, { recursive: true }),
      mkdir(storageDirectory, { recursive: true })
    ])
    const runtime = await resolvePackagedRuntime(installDirectory, env)
    trace('acp:spawn-first')
    first = await connectPackagedAcp({
      ...runtime,
      storageDirectory
    })
    await initializeAgent(first.connection)
    await authenticateAgent(first.connection, model.endpoint)
    trace('acp:first-initialized')
    const { sessionId } = await first.connection.agent.request(acp.methods.agent.session.new, {
      cwd: workspace,
      mcpServers: [mcp.config]
    })
    const interrupted = first.connection.agent
      .request(acp.methods.agent.session.prompt, {
        sessionId,
        prompt: [{ type: 'text', text: 'Use the certification tool.' }]
      })
      .catch((error) => error)
    await withTimeout(mcp.firstCall, 'packaged Soma Agent MCP tool call', 60_000)
    trace('acp:tool-observed')
    await terminateChild(first.child, first.exit)
    await interrupted

    trace('acp:spawn-resumed')
    resumed = await connectPackagedAcp({
      ...runtime,
      storageDirectory
    })
    await initializeAgent(resumed.connection)
    await authenticateAgent(resumed.connection, model.endpoint)
    await resumed.connection.agent.request(acp.methods.agent.session.resume, {
      sessionId,
      cwd: workspace,
      mcpServers: [mcp.config]
    })
    const response = await resumed.connection.agent.request(acp.methods.agent.session.prompt, {
      sessionId,
      prompt: [{ type: 'text', text: 'Continue without replaying the side effect.' }]
    })
    if (response.stopReason !== 'end_turn') {
      throw new Error(`Resumed Soma Agent turn stopped with ${response.stopReason}.`)
    }
    if (mcp.calls.length !== 1) {
      throw new Error(`Resumed Soma Agent replayed the MCP side effect ${mcp.calls.length} times.`)
    }
    if (!model.state.sawUnverifiedRecovery) {
      throw new Error('Packaged Soma Agent resume did not preserve the interrupted receipt.')
    }
    if (
      !resumed.updates.some(
        (notification) =>
          notification.update.sessionUpdate === 'agent_message_chunk' &&
          notification.update.content.type === 'text' &&
          notification.update.content.text === 'Packaged Soma Agent resumed safely.'
      )
    ) {
      throw new Error('Packaged Soma Agent did not stream the resumed response through ACP.')
    }
    if (first.approvals.length + resumed.approvals.length !== 1) {
      throw new Error(
        `Expected one permission approval across interruption and resume, received ${
          first.approvals.length + resumed.approvals.length
        }.`
      )
    }
    if (
      model.state.authorization.some((value) => value !== 'Bearer soma-agent-certification-token')
    ) {
      throw new Error('Packaged Soma Agent did not authenticate to the loopback model bridge.')
    }
    trace('acp:verified')
  } catch (error) {
    const diagnostics = [first?.stderr(), resumed?.stderr()].filter(Boolean).join('\n')
    primaryError = diagnostics
      ? new Error(`${error instanceof Error ? error.message : String(error)}\n${diagnostics}`, {
          cause: error
        })
      : error
  } finally {
    await Promise.allSettled([
      closeQuietly(() => first?.close()),
      closeQuietly(() => resumed?.close()),
      closeQuietly(model.close),
      closeQuietly(mcp.close),
      cleanupTree(root)
    ])
  }
  if (primaryError) throw primaryError
  return {
    initialized: true,
    toolCallAuthorized: true,
    resumedWithoutReplay: true,
    modelRequests: model.state.calls.length
  }
}

const mcpEnvironment = (environment, values) =>
  Object.entries({ ...stringEnvironment(environment), ...values }).map(([name, value]) => ({
    name,
    value
  }))

const createPackagedStdioMcpServer = (runtime, serverName, serverArg, values) => ({
  name: serverName,
  command: runtime.executable,
  args: [runtime.entryPath, serverArg],
  env: mcpEnvironment(runtime.env, values)
})

const certifyFullToolchain = async ({ installDirectory, env }) => {
  trace('toolchain:start')
  const root = await mkdtemp(join(env.TEMP || tmpdir(), CERTIFICATION_ROOT_PREFIX))
  const workspace = join(root, 'workspace')
  const artifactStorage = join(root, 'artifacts')
  const currentRunFile = join(root, 'current-run.json')
  const storageDirectory = join(root, 'soma-agent')
  const skillRoot = join(root, 'skill-runtime')
  const skillsDirectory = join(skillRoot, 'skills')
  const model = await startToolchainModelServer()
  let rpc
  let child
  let primaryError
  try {
    await Promise.all([
      mkdir(workspace, { recursive: true }),
      mkdir(artifactStorage, { recursive: true }),
      mkdir(storageDirectory, { recursive: true }),
      mkdir(join(skillsDirectory, CERTIFICATION_SKILL_NAME), { recursive: true })
    ])
    await writeFile(
      join(skillsDirectory, CERTIFICATION_SKILL_NAME, 'SKILL.md'),
      [
        '---',
        `name: ${CERTIFICATION_SKILL_NAME}`,
        'description: Windows packaged Soma Agent certification skill.',
        '---',
        '',
        '# Windows certification skill',
        '',
        'WINDOWS_AGENT_SKILL_OK',
        ''
      ].join('\n'),
      'utf8'
    )
    await writeFile(
      currentRunFile,
      JSON.stringify({
        artifactRunId: CERTIFICATION_ARTIFACT_RUN_ID,
        appSessionId: CERTIFICATION_APP_SESSION_ID,
        artifactStorageSessionId: CERTIFICATION_APP_SESSION_ID,
        rootFrameId: 'soma-agent-certification-root-frame',
        agentFrameId: 'soma-agent-certification-agent-frame',
        messageBranchId: 'soma-agent-certification-branch',
        runtimeSegmentId: 'soma-agent-certification-runtime',
        promptMessageId: 'soma-agent-certification-prompt',
        notebookSessionId: CERTIFICATION_APP_SESSION_ID,
        rpcCapabilityToken: CERTIFICATION_RPC_TOKEN
      }),
      'utf8'
    )
    rpc = await startCertificationRpcServer({ artifactStorage })
    const runtime = await resolvePackagedRuntime(installDirectory, env)
    const mcpServers = [
      createPackagedStdioMcpServer(
        runtime,
        'open-science-notebook',
        '--open-science-notebook-mcp',
        {
          OPEN_SCIENCE_NOTEBOOK_RPC_ENDPOINT: rpc.endpoint,
          OPEN_SCIENCE_NOTEBOOK_RPC_SOCKET_PATH: rpc.socketPath,
          OPEN_SCIENCE_NOTEBOOK_RPC_TOKEN: CERTIFICATION_RPC_TOKEN,
          OPEN_SCIENCE_NOTEBOOK_PROJECT_ID: CERTIFICATION_PROJECT_ID,
          OPEN_SCIENCE_NOTEBOOK_SESSION_ID: CERTIFICATION_APP_SESSION_ID,
          OPEN_SCIENCE_NOTEBOOK_WORKSPACE_CWD: workspace,
          OPEN_SCIENCE_NOTEBOOK_MEMORY_TOOLS: '0'
        }
      ),
      createPackagedStdioMcpServer(
        runtime,
        'open-science-artifacts',
        '--open-science-artifact-mcp',
        {
          OPEN_SCIENCE_ARTIFACT_STORAGE_ROOT: artifactStorage,
          OPEN_SCIENCE_ARTIFACT_PROJECT_ID: CERTIFICATION_PROJECT_ID,
          OPEN_SCIENCE_ARTIFACT_SESSION_ID: CERTIFICATION_APP_SESSION_ID,
          OPEN_SCIENCE_ARTIFACT_CURRENT_RUN_FILE: currentRunFile,
          OPEN_SCIENCE_ARTIFACT_ALLOWED_IMPORT_ROOTS: JSON.stringify([workspace]),
          OPEN_SCIENCE_ARTIFACT_RPC_ENDPOINT: rpc.endpoint,
          OPEN_SCIENCE_ARTIFACT_RPC_SOCKET_PATH: rpc.socketPath
        }
      ),
      createPackagedStdioMcpServer(runtime, 'skills', '--open-science-skill-runtime-mcp', {
        OPEN_SCIENCE_SKILL_RUNTIME_ROOT: skillRoot,
        OPEN_SCIENCE_SKILL_RUNTIME_DIRECTORY: skillsDirectory,
        OPEN_SCIENCE_SKILL_RUNTIME_ALLOWED_NAMES: JSON.stringify([CERTIFICATION_SKILL_NAME]),
        OPEN_SCIENCE_SKILL_RUNTIME_INSTALLED_COUNT: '1',
        OPEN_SCIENCE_SKILL_RUNTIME_ENABLED_COUNT: '1',
        OPEN_SCIENCE_SKILL_RUNTIME_INSTALLED_NAMES: JSON.stringify([CERTIFICATION_SKILL_NAME]),
        OPEN_SCIENCE_SKILL_RUNTIME_ENABLED_NAMES: JSON.stringify([CERTIFICATION_SKILL_NAME])
      })
    ]
    trace('toolchain:spawn')
    child = await connectPackagedAcp({
      ...runtime,
      storageDirectory
    })
    await initializeAgent(child.connection)
    await authenticateAgent(child.connection, model.endpoint)
    const { sessionId } = await child.connection.agent.request(acp.methods.agent.session.new, {
      cwd: workspace,
      mcpServers
    })
    trace('toolchain:prompt')
    const response = await withTimeout(
      child.connection.agent.request(acp.methods.agent.session.prompt, {
        sessionId,
        prompt: [{ type: 'text', text: 'Exercise Notebook, Skills, and Artifacts.' }]
      }),
      'packaged Soma Agent full toolchain',
      90_000
    )
    if (response.stopReason !== 'end_turn') {
      throw new Error(`Full toolchain turn stopped with ${response.stopReason}.`)
    }
    if (
      !model.state.sawNotebookResult ||
      !model.state.sawSkillResult ||
      !model.state.sawArtifactResult
    ) {
      throw new Error(
        `Full toolchain results were not observed: ${JSON.stringify({
          notebook: model.state.sawNotebookResult,
          skills: model.state.sawSkillResult,
          artifacts: model.state.sawArtifactResult
        })}`
      )
    }
    if (child.approvals.length !== 3) {
      throw new Error(
        `Expected three ACP approvals for Notebook, Skills, and Artifacts, received ${child.approvals.length}.`
      )
    }
    if (!rpc.methods.includes('executeShell') || !rpc.methods.includes('artifactSaveVersion')) {
      throw new Error(`Packaged toolchain RPC calls were incomplete: ${rpc.methods.join(', ')}`)
    }
    if (
      !child.updates.some(
        (notification) =>
          notification.update.sessionUpdate === 'agent_message_chunk' &&
          notification.update.content.type === 'text' &&
          notification.update.content.text === 'Windows Soma Agent toolchain verified.'
      )
    ) {
      throw new Error('Packaged Soma Agent did not stream the full-toolchain response.')
    }
    trace('toolchain:verified')
  } catch (error) {
    const diagnostics = child?.stderr().trim()
    primaryError = diagnostics
      ? new Error(`${error instanceof Error ? error.message : String(error)}\n${diagnostics}`, {
          cause: error
        })
      : error
  } finally {
    await Promise.allSettled([
      closeQuietly(() => child?.close()),
      closeQuietly(model.close),
      closeQuietly(() => rpc?.close()),
      cleanupTree(root)
    ])
  }
  if (primaryError) throw primaryError
  return {
    notebookMcp: true,
    skillsMcp: true,
    artifactsMcp: true,
    rpcMethods: [...rpc.methods],
    modelRequests: model.state.calls.length
  }
}

const certifyDelegatedRuntime = async ({ installDirectory, env }) => {
  trace('delegation:start')
  const root = await mkdtemp(join(env.TEMP || tmpdir(), CERTIFICATION_ROOT_PREFIX))
  const workspace = join(root, 'workspace')
  const storageDirectory = join(root, 'runtime', 'soma-agent')
  const server = createServer(async (request, response) => {
    const body = JSON.parse(await readRequestBody(request))
    const tools = (Array.isArray(body.tools) ? body.tools : [])
      .map((tool) => tool?.function?.name ?? tool?.name)
      .filter(Boolean)
    if (tools.some((name) => /delegate|subagent/i.test(name))) {
      response.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' })
      response.end('Soma Agent advertised an unexpected framework-native delegation tool.')
      return
    }
    response.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache',
      connection: 'close'
    })
    response.end(textResponse('Delegated Soma Agent verified.'))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  server.unref()
  const endpoint = `http://127.0.0.1:${server.address().port}/v1/chat/completions`
  let child
  let primaryError
  try {
    await Promise.all([
      mkdir(workspace, { recursive: true }),
      mkdir(storageDirectory, { recursive: true })
    ])
    const runtime = await resolvePackagedRuntime(installDirectory, env)
    child = await connectPackagedAcp({
      ...runtime,
      storageDirectory
    })
    await initializeAgent(child.connection)
    await authenticateAgent(child.connection, endpoint)
    const { sessionId } = await child.connection.agent.request(acp.methods.agent.session.new, {
      cwd: workspace,
      mcpServers: [],
      _meta: {
        'soma-agent/owner': {
          projectId: 'soma-agent-certification-parent'
        }
      }
    })
    const response = await child.connection.agent.request(acp.methods.agent.session.prompt, {
      sessionId,
      prompt: [{ type: 'text', text: 'Confirm delegated runtime isolation.' }]
    })
    if (response.stopReason !== 'end_turn') {
      throw new Error(`Delegated runtime turn stopped with ${response.stopReason}.`)
    }
    await child.connection.agent.request(acp.methods.agent.session.close, { sessionId })
    let rejectedMismatch = false
    try {
      await child.connection.agent.request(acp.methods.agent.session.resume, {
        sessionId,
        cwd: workspace,
        mcpServers: [],
        _meta: {
          'soma-agent/owner': {
            projectId: 'soma-agent-certification-wrong-parent',
            sessionId
          }
        }
      })
    } catch (error) {
      rejectedMismatch = /resume owner mismatch/i.test(String(error))
    }
    if (!rejectedMismatch) {
      throw new Error('Delegated Soma Agent accepted a mismatched owner resume.')
    }
    await child.connection.agent.request(acp.methods.agent.session.resume, {
      sessionId,
      cwd: workspace,
      mcpServers: [],
      _meta: {
        'soma-agent/owner': {
          projectId: 'soma-agent-certification-parent',
          sessionId
        }
      }
    })
    trace('delegation:verified')
  } catch (error) {
    const diagnostics = child?.stderr().trim()
    primaryError = diagnostics
      ? new Error(`${error instanceof Error ? error.message : String(error)}\n${diagnostics}`, {
          cause: error
        })
      : error
  } finally {
    await Promise.allSettled([
      closeQuietly(() => child?.close()),
      closeQuietly(
        () =>
          new Promise((resolveClose) => {
            server.closeAllConnections()
            server.close(() => resolveClose())
          })
      ),
      cleanupTree(root)
    ])
  }
  if (primaryError) throw primaryError
  return {
    isolatedStorage: true,
    ownerBinding: true,
    mismatchedOwnerRejected: true,
    frameworkNativeDelegationAbsent: true
  }
}

const requestJson = (url, { method = 'GET', body, timeoutMs = REQUEST_TIMEOUT_MS } = {}) =>
  new Promise((resolveRequest, rejectRequest) => {
    const payload = body === undefined ? undefined : JSON.stringify(body)
    const request = httpRequest(
      url,
      {
        method,
        agent: false,
        headers: {
          connection: 'close',
          ...(payload
            ? {
                'content-type': 'application/json',
                'content-length': Buffer.byteLength(payload)
              }
            : {})
        }
      },
      (response) => {
        const chunks = []
        response.on('data', (chunk) => chunks.push(Buffer.from(chunk)))
        response.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8')
          resolveRequest({
            status: response.statusCode ?? 0,
            text,
            json: () => JSON.parse(text)
          })
        })
      }
    )
    request.setTimeout(timeoutMs, () => request.destroy(new Error(`Request timed out: ${url}`)))
    request.on('error', rejectRequest)
    if (payload) request.write(payload)
    request.end()
  })

const webRpc = async (endpoint, auth, channel, args = []) => {
  const response = await requestJson(
    `${endpoint}/rpc/${encodeURIComponent(channel)}${auth ? `?${auth}` : ''}`,
    {
      method: 'POST',
      body: { protocolVersion: WEB_RPC_PROTOCOL_VERSION, args }
    }
  )
  if (response.status !== 200) {
    throw new Error(`Packaged RPC ${channel} returned HTTP ${response.status}: ${response.text}`)
  }
  const payload = response.json()
  if (!payload.ok) throw new Error(`Packaged RPC ${channel} failed: ${response.text}`)
  return payload.result
}

const shutdownPackagedApp = async (endpoint, auth) => {
  const response = await requestJson(`${endpoint}/api/shutdown${auth ? `?${auth}` : ''}`, {
    method: 'POST'
  })
  if (response.status !== 202) {
    throw new Error(`Packaged app shutdown returned HTTP ${response.status}: ${response.text}`)
  }
}

const launchRoutingProfile = async ({
  installDirectory,
  baseEnvironment,
  root,
  name,
  settings
}) => {
  const profile = join(root, name, 'profile')
  const storageRoot = join(root, name, 'data')
  const environment = {
    ...baseEnvironment,
    HOME: profile,
    USERPROFILE: profile,
    APPDATA: join(profile, 'AppData', 'Roaming'),
    LOCALAPPDATA: join(profile, 'AppData', 'Local'),
    TEMP: join(profile, 'Temp'),
    TMP: join(profile, 'Temp'),
    OPEN_SCIENCE_CONFIG_ROOT: storageRoot,
    OPEN_SCIENCE_E2E_STORAGE_ROOT: storageRoot
  }
  delete environment.ELECTRON_RUN_AS_NODE
  await Promise.all([
    mkdir(environment.APPDATA, { recursive: true }),
    mkdir(environment.LOCALAPPDATA, { recursive: true }),
    mkdir(environment.TEMP, { recursive: true }),
    mkdir(storageRoot, { recursive: true })
  ])
  await writeFile(join(storageRoot, 'settings.json'), JSON.stringify(settings, null, 2), 'utf8')

  const executable = await resolveInstalledExecutable(installDirectory)
  const child = spawn(executable, ['--open-science-headless', '--serve=0'], {
    env: stringEnvironment(environment),
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true
  })
  let stdout = ''
  let stderr = ''
  child.stdout.setEncoding('utf8')
  child.stderr.setEncoding('utf8')
  child.stdout.on('data', (chunk) => {
    stdout += chunk
  })
  child.stderr.on('data', (chunk) => {
    stderr += chunk
  })
  const output = () => `${stdout}${stderr ? `\n${stderr}` : ''}`
  const exit = observeChildExit(child)
  let endpoint
  let auth
  try {
    const service = await Promise.race([
      waitFor(`the ${name} packaged app web service`, () =>
        authenticatePackagedAppEndpoint(output(), [storageRoot])
      ),
      exit.then(({ code, signal }) => {
        throw new Error(
          `Packaged app exited before routing certification (${String(code)}/${String(signal)}).\n${output()}`
        )
      })
    ])
    endpoint = service.endpoint
    auth = service.auth
    await waitFor(
      `the ${name} packaged app settings RPC`,
      async () => {
        const response = await requestJson(
          `${endpoint}/rpc/${encodeURIComponent('settings:get-settings')}${auth ? `?${auth}` : ''}`,
          {
            method: 'POST',
            body: { protocolVersion: WEB_RPC_PROTOCOL_VERSION, args: [] }
          }
        )
        return response.status === 200
      },
      STARTUP_TIMEOUT_MS
    )
    return {
      endpoint,
      auth,
      output,
      close: async () => {
        try {
          await shutdownPackagedApp(endpoint, auth)
        } catch {
          await terminateChild(child, exit)
          return
        }
        try {
          await withTimeout(exit, 'packaged app shutdown', SHUTDOWN_TIMEOUT_MS)
          destroyChildStreams(child)
        } catch {
          await terminateChild(child, exit)
        }
      }
    }
  } catch (error) {
    await terminateChild(child, exit)
    throw new Error(`${error instanceof Error ? error.message : String(error)}\n${output()}`, {
      cause: error
    })
  }
}

const frameworkIds = (snapshot) =>
  Array.isArray(snapshot.agentFrameworks)
    ? snapshot.agentFrameworks.map((framework) => framework.id)
    : []

const assertAgentRoutingSnapshot = (snapshot, expected, label) => {
  if (snapshot.agentFrameworkId !== expected) {
    throw new Error(
      `${label} resolved to ${String(snapshot.agentFrameworkId)} instead of ${expected}.`
    )
  }
  const frameworks = frameworkIds(snapshot)
  if (!frameworks.includes('soma-agent') || !frameworks.includes('claude-code')) {
    throw new Error(
      `${label} did not expose both Soma Agent and Claude Code: ${frameworks.join(', ')}`
    )
  }
}

const buildCustomProviderSettings = () => ({
  version: 2,
  providers: [
    {
      id: CERTIFICATION_CUSTOM_PROVIDER_ID,
      type: 'custom',
      name: 'Soma Agent Certification Provider',
      apiEndpoints: ['openai'],
      baseUrl: 'http://127.0.0.1:9/v1',
      model: 'certification-model'
    }
  ],
  activeProviderId: CERTIFICATION_CUSTOM_PROVIDER_ID,
  activeModel: 'certification-model'
})

const buildClaudeFallbackSettings = () => ({
  version: 2,
  providers: [
    {
      id: CERTIFICATION_CLAUDE_PROVIDER_ID,
      type: 'claude-shared',
      name: 'Claude'
    }
  ],
  activeProviderId: CERTIFICATION_CLAUDE_PROVIDER_ID
})

const certifyPackagedSomaAgentRouting = async ({ installDirectory, env }) => {
  trace('routing:start')
  const root = await mkdtemp(join(env.TEMP || tmpdir(), CERTIFICATION_ROOT_PREFIX))
  let custom
  let claude
  let primaryError
  try {
    custom = await launchRoutingProfile({
      installDirectory,
      baseEnvironment: env,
      root,
      name: 'custom-provider',
      settings: buildCustomProviderSettings()
    })
    const defaultCustom = await webRpc(custom.endpoint, custom.auth, 'settings:get-settings')
    assertAgentRoutingSnapshot(defaultCustom, 'soma-agent', 'Custom Provider default')
    trace('routing:custom-default-verified')

    const fallbackResponse = await requestJson(
      `${custom.endpoint}/api/v1/settings/agent-routing${custom.auth ? `?${custom.auth}` : ''}`,
      {
        method: 'PATCH',
        body: { framework: 'claude-code' }
      }
    )
    if (fallbackResponse.status !== 200) {
      throw new Error(
        `Packaged agent-routing update returned HTTP ${fallbackResponse.status}: ${fallbackResponse.text}`
      )
    }
    const fallback = fallbackResponse.json()
    if (fallback.data?.configured?.framework !== 'claude-code') {
      throw new Error(
        `Packaged agent-routing update did not select Claude Code: ${fallbackResponse.text}`
      )
    }
    const persistedFallback = await webRpc(custom.endpoint, custom.auth, 'settings:get-settings')
    assertAgentRoutingSnapshot(persistedFallback, 'claude-code', 'Explicit Claude Code fallback')
    trace('routing:explicit-fallback-verified')
    await custom.close()
    custom = undefined

    claude = await launchRoutingProfile({
      installDirectory,
      baseEnvironment: env,
      root,
      name: 'claude-subscription',
      settings: buildClaudeFallbackSettings()
    })
    const defaultClaude = await webRpc(claude.endpoint, claude.auth, 'settings:get-settings')
    assertAgentRoutingSnapshot(defaultClaude, 'claude-code', 'Claude subscription default')
    trace('routing:claude-default-verified')
  } catch (error) {
    primaryError = error
  } finally {
    await Promise.allSettled([
      closeQuietly(() => custom?.close()),
      closeQuietly(() => claude?.close()),
      cleanupTree(root)
    ])
  }
  if (primaryError) throw primaryError
  return {
    customProviderDefaultsToSomaAgent: true,
    explicitClaudeCodeFallbackPersists: true,
    claudeSubscriptionDefaultsToClaudeCode: true
  }
}

const certifyPackagedSomaAgent = async ({ installDirectory, env = process.env }) => {
  const appDirectory = resolve(installDirectory)
  const acp = await certifyAcpChild({ installDirectory: appDirectory, env })
  const toolchain = await certifyFullToolchain({ installDirectory: appDirectory, env })
  const delegation = await certifyDelegatedRuntime({ installDirectory: appDirectory, env })
  const routing = await certifyPackagedSomaAgentRouting({
    installDirectory: appDirectory,
    env
  })
  return {
    ok: true,
    installDirectory: appDirectory,
    acp,
    toolchain,
    delegation,
    routing
  }
}

const parseArguments = (argv) => {
  const index = argv.indexOf('--app-dir')
  const appDirectory = index === -1 ? undefined : argv[index + 1]
  if (!appDirectory) {
    throw new Error(
      'Usage: node scripts/soma-agent-windows-certification.mjs --app-dir <win-unpacked>'
    )
  }
  return { installDirectory: resolve(appDirectory) }
}

const invokedAsScript =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href

if (invokedAsScript) {
  try {
    if (process.platform !== 'win32') {
      throw new Error('Soma Agent Windows certification requires Windows.')
    }
    const options = parseArguments(process.argv.slice(2))
    const result = await certifyPackagedSomaAgent(options)
    console.log(JSON.stringify(result, null, 2))
    process.exit(0)
  } catch (error) {
    console.error(error instanceof Error ? error.stack || error.message : String(error))
    process.exit(1)
  }
}

export {
  assertAgentRoutingSnapshot,
  buildClaudeFallbackSettings,
  buildCustomProviderSettings,
  certifyPackagedSomaAgent,
  certifyPackagedSomaAgentRouting
}
