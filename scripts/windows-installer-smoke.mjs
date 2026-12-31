import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import {
  access,
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  stat,
  writeFile
} from 'node:fs/promises'
import { createServer, request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, join, resolve, win32 } from 'node:path'
import { pathToFileURL } from 'node:url'
import { isDeepStrictEqual } from 'node:util'

import { extractFile } from '@electron/asar'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import {
  readDesktopSqliteVersion,
  readDatabaseMigrationLedger,
  seedLegacyDatabase,
  verifyDatabaseMigrationLedger,
  verifyLegacyProjectPreserved,
  writeDatabaseMigrationCertification
} from './database-migration-ledger-smoke.mjs'
import { authenticatePackagedAppEndpoint } from './packaged-web-service-auth.mjs'
import { verifyPackagedAsar } from './verify-packaged-asar.mjs'
import { verifyPdfTranslationResources } from './verify-packaged-resources.mjs'

const APP_EXECUTABLE = 'soma.exe'
const LEGACY_APP_EXECUTABLE = 'open-science.exe'
const ARTIFACT_MCP_SERVER_ARG = '--open-science-artifact-mcp'
const NOTEBOOK_MCP_SERVER_ARG = '--open-science-notebook-mcp'
const CONFIG_DIRECTORY = '.open-science'
const PROCESS_TIMEOUT_MS = 120_000
// The silent NSIS install unpacks a 650 MB+ payload; loaded CI runners exceeded the generic
// process budget twice, so the installer gets its own ceiling (the step budget is 10 minutes).
const INSTALLER_TIMEOUT_MS = 300_000
const STARTUP_TIMEOUT_MS = 60_000
const SHUTDOWN_TIMEOUT_MS = 60_000
const HTTP_REQUEST_TIMEOUT_MS = 15_000
// Keep the installer smoke step's 10-minute CI budget for launch, migrations, and shutdown too.
const NOTEBOOK_ENV_PROVISION_TIMEOUT_MS = 8 * 60_000
const TERMINATION_TIMEOUT_MS = 10_000
const MCP_REQUEST_TIMEOUT_MS = 30_000
const SMOKE_ROOT_PREFIX = 'open-science-installer-smoke-'
// A full smoke root contains the unpacked app, runtime caches, databases, and isolated profile;
// deleting it on a Defender-scanned Windows host can exceed 30 seconds even when no file is locked.
// Keep the cleanup bounded, but leave enough headroom for a real 2-3 GB recursive delete.
const SMOKE_CLEANUP_TIMEOUT_MS = 90_000
const DEFAULT_APP_GUID = '687a68f8-8cd6-554d-985c-409a375369d8'
const APP_GUID = DEFAULT_APP_GUID
const APP_DISPLAY_NAME = 'Soma'
const START_MENU_SHORTCUT_NAME = 'Soma'
const INSTALLER_IDENTITY_OVERRIDE_ENV = [
  'SOMA_INSTALLER_GUID',
  'SOMA_INSTALLER_DISPLAY_NAME',
  'SOMA_INSTALLER_SHORTCUT_NAME'
]
const RPC_SMOKE_ROOT_PREFIX = 'open-science-rpc-smoke-'
const UPGRADE_SENTINEL_PREFIX = 'installer-smoke-upgrade-sentinel-'
const UPGRADE_SENTINEL_CONTENT = 'previous-version-profile-preserved\n'
const RPC_SMOKE_CONTENT = 'windows-rpc-smoke\n'
const ORPHANED_UNINSTALLER_LOCK_SCENARIO = 'orphaned-uninstaller-lock'
const RPC_SMOKE_RESERVATION_ID = 'installer-smoke-reservation'
const RPC_SMOKE_ARTIFACT_SCOPE = {
  projectId: 'installer-smoke-project',
  appSessionId: 'installer-smoke-session',
  artifactStorageSessionId: 'installer-smoke-session',
  artifactRunId: 'installer-smoke-artifact-run'
}
const RPC_SMOKE_SAVE_PROVENANCE = {
  rootFrameId: 'installer-smoke-root-frame',
  agentFrameId: 'installer-smoke-agent-frame',
  messageBranchId: 'installer-smoke-branch',
  runtimeSegmentId: 'installer-smoke-runtime',
  promptMessageId: 'installer-smoke-prompt'
}
const RPC_SMOKE_INLINE_SOURCE = {
  kind: 'inline',
  content: Buffer.from(RPC_SMOKE_CONTENT).toString('base64'),
  encoding: 'base64'
}

const delay = (milliseconds) =>
  new Promise((resolveDelay) => setTimeout(resolveDelay, milliseconds))

const pathExists = async (path) => {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}

const findSetupInstaller = async (directory) => {
  const entries = await readdir(directory, { withFileTypes: true })
  const candidates = entries
    .filter(
      (entry) => entry.isFile() && /-win-x64-(?:internal-unsigned-)?setup\.exe$/i.test(entry.name)
    )
    .map((entry) => join(directory, entry.name))

  if (candidates.length !== 1) {
    throw new Error(
      `Expected exactly one Windows setup executable in ${directory}; found ${candidates.length}.`
    )
  }
  return candidates[0]
}

const installerVersion = (installer) => {
  const match = basename(installer).match(
    /^(?:Soma|aipoch-open-science)-(.+)-win-x64-(?:internal-unsigned-)?setup\.exe$/i
  )
  if (!match) throw new Error(`Cannot derive the app version from installer: ${installer}`)
  return match[1]
}

const buildSmokePlan = ({ currentInstaller, previousInstaller }) => [
  ...(previousInstaller
    ? [
        { installer: previousInstaller, phase: 'previous' },
        { installer: currentInstaller, phase: 'current', runningInstaller: previousInstaller },
        { installer: currentInstaller, phase: 'restart', reuseInstallation: true },
        {
          installer: previousInstaller,
          phase: 'rollback',
          runningInstaller: currentInstaller,
          launchInstalledApp: false
        },
        { installer: currentInstaller, phase: 'current' }
      ]
    : [
        { installer: currentInstaller, phase: 'current' },
        { installer: currentInstaller, phase: 'restart', reuseInstallation: true }
      ])
]

const executeSmokePlan = async (plan, runCycle) => {
  for (const cycle of plan) await runCycle(cycle)
}

// Node's Fetch implementation rejects several registered ports, including the packaged app's
// default 5060 (SIP). Use the HTTP client directly for localhost probes so the installer smoke
// tests the application rather than the Fetch port blocklist.
const httpFetchWithTimeout = (input, init = {}, timeoutMs = HTTP_REQUEST_TIMEOUT_MS) =>
  new Promise((resolveResponse, rejectResponse) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url)
    const transport = url.protocol === 'https:' ? httpsRequest : httpRequest
    const rawHeaders =
      init.headers instanceof Headers ? Object.fromEntries(init.headers) : init.headers
    const request = transport(
      url,
      { method: init.method ?? 'GET', headers: rawHeaders },
      (response) => {
        const chunks = []
        response.on('data', (chunk) => chunks.push(Buffer.from(chunk)))
        response.on('end', () => {
          const body = Buffer.concat(chunks)
          resolveResponse({
            status: response.statusCode ?? 0,
            ok: (response.statusCode ?? 0) >= 200 && (response.statusCode ?? 0) < 300,
            headers: new Headers(
              Object.entries(response.headers).flatMap(([name, value]) =>
                value === undefined
                  ? []
                  : [[name, Array.isArray(value) ? value.join(', ') : String(value)]]
              )
            ),
            text: async () => body.toString('utf8'),
            json: async () => JSON.parse(body.toString('utf8')),
            arrayBuffer: async () =>
              body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength)
          })
        })
      }
    )
    request.setTimeout(timeoutMs, () => {
      const timeoutError = new Error(`Request timed out after ${timeoutMs}ms.`)
      timeoutError.name = 'TimeoutError'
      request.destroy(timeoutError)
    })
    request.on('error', rejectResponse)
    if (init.body !== undefined && init.body !== null) request.write(init.body)
    request.end()
  })

const fetchWithTimeout = (
  input,
  init = {},
  timeoutMs = HTTP_REQUEST_TIMEOUT_MS,
  fetchImpl = httpFetchWithTimeout
) => fetchImpl(input, { ...init, signal: AbortSignal.timeout(timeoutMs) }, timeoutMs)

const requestPackagedAppShutdown = async (endpoint, auth, fetchImpl = fetchWithTimeout) => {
  const response = await fetchImpl(`${endpoint}/api/shutdown?${auth}`, { method: 'POST' })
  // Drain the response before waiting for Electron to exit. Leaving an Undici response body unread
  // keeps its HTTP connection active, while the app's quit path waits for the web server to close.
  // Waiting for exit first would therefore deadlock the smoke harness against the app under test.
  const body = await response.text()
  if (response.status !== 202) {
    throw new Error(
      `Installed app shutdown returned HTTP ${response.status}.${body ? ` ${body}` : ''}`
    )
  }
}

const runPackagedNotebookEnvironmentSmoke = async (
  endpoint,
  auth,
  fetchImpl = fetchWithTimeout
) => {
  const response = await fetchImpl(
    `${endpoint}/rpc/notebook-env:provision?${auth}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        protocolVersion: 1,
        args: ['python', `installer-smoke-${randomUUID()}`]
      })
    },
    NOTEBOOK_ENV_PROVISION_TIMEOUT_MS
  )
  const body = await response.text()
  if (!response.ok) {
    throw new Error(
      `Packaged Notebook environment provisioning returned HTTP ${response.status}. ${body}`
    )
  }
  let result
  try {
    result = JSON.parse(body)
  } catch {
    throw new Error(`Packaged Notebook environment provisioning returned invalid JSON: ${body}`)
  }
  if (result?.protocolVersion !== 1 || result?.ok !== true) {
    throw new Error(`Packaged Notebook environment provisioning failed: ${body}`)
  }
}

const parsePackagedAppEndpoint = (output) => {
  const match = output.match(
    /(?:Soma|Open-Science) Web:\s+(http:\/\/127\.0\.0\.1:\d+\/(?:\?token=[A-Za-z0-9_-]+)?)/
  )
  if (!match) return undefined

  const url = new URL(match[1])
  const token = url.searchParams.get('token')
  return {
    endpoint: url.origin,
    ...(token ? { auth: `token=${encodeURIComponent(token)}` } : {})
  }
}

const readPackagedAppConfigRoot = async (
  bootstrap,
  expectedVersion,
  { auth, legacyConfigRoots = [], readToken = readFile } = {}
) => {
  if (
    !['Soma', 'Open-Science'].includes(bootstrap.appName) ||
    bootstrap.appVersion !== expectedVersion ||
    bootstrap.platform !== 'win32'
  ) {
    throw new Error(`Unexpected installed app bootstrap: ${JSON.stringify(bootstrap)}`)
  }
  if (bootstrap.configRoot !== undefined) {
    if (typeof bootstrap.configRoot !== 'string' || !win32.isAbsolute(bootstrap.configRoot)) {
      throw new Error('Installed app did not report an absolute Windows config root.')
    }
    return bootstrap.configRoot
  }

  const candidates = [
    ...new Map(
      legacyConfigRoots
        .filter((candidate) => typeof candidate === 'string' && win32.isAbsolute(candidate))
        .map((candidate) => [win32.resolve(candidate).toLowerCase(), candidate])
    ).values()
  ]
  if (candidates.length === 0) {
    throw new Error('Installed app did not report an absolute Windows config root.')
  }
  const endpointToken = auth ? new URLSearchParams(auth).get('token') : undefined
  if (!endpointToken) {
    throw new Error('Cannot authenticate the legacy installed app config root without its token.')
  }
  // Older packaged builds do not report configRoot. Electron has ignored the child USERPROFILE in
  // hosted runs, but retain the isolated profile as a compatibility candidate. The endpoint token
  // authenticates whichever directory the previous app actually used instead of trusting either.
  for (const candidate of candidates) {
    try {
      const storedToken = (await readToken(win32.join(candidate, 'web-token'), 'utf8')).trim()
      if (storedToken === endpointToken) return candidate
    } catch {
      // Try the next authenticated candidate.
    }
  }
  throw new Error('Cannot authenticate the legacy installed app config root from its token file.')
}

const terminateProcessTree = async (
  child,
  timeoutMs = TERMINATION_TIMEOUT_MS,
  spawnProcess = spawn
) => {
  if (!child.pid) return
  const killDirectly = () => {
    try {
      child.kill()
    } catch {
      // Best effort: the process may already have exited between the timeout and fallback.
    }
  }
  let terminator
  try {
    terminator = spawnProcess('taskkill.exe', ['/pid', String(child.pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true
    })
  } catch {
    killDirectly()
    return
  }
  await new Promise((resolveTermination) => {
    let settled = false
    const finish = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolveTermination()
    }
    const timer = setTimeout(() => {
      try {
        terminator.kill()
      } catch {
        // The taskkill process may have exited without delivering its event yet.
      }
      terminator.unref?.()
      killDirectly()
      finish()
    }, timeoutMs)
    terminator.once('error', () => {
      killDirectly()
      finish()
    })
    terminator.once('exit', (code) => {
      if (code !== 0 && code !== null) killDirectly()
      finish()
    })
  })
}

const runProcess = (executable, args, options = {}, terminate = terminateProcessTree) =>
  new Promise((resolveProcess, rejectProcess) => {
    const child = spawn(executable, args, {
      cwd: options.cwd,
      env: options.env,
      windowsHide: true
    })
    let stdout = ''
    let stderr = ''
    let settled = false
    let stopping = false
    let abortProcess

    child.stdout?.setEncoding('utf8')
    child.stderr?.setEncoding('utf8')
    child.stdout?.on('data', (chunk) => {
      stdout += chunk
      options.onStdout?.(stdout)
    })
    child.stderr?.on('data', (chunk) => {
      stderr += chunk
    })

    const finish = (error, code) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (abortProcess) options.signal?.removeEventListener('abort', abortProcess)
      if (error) rejectProcess(error)
      else resolveProcess({ code, stdout, stderr })
    }

    const stopProcess = (error) => {
      if (settled || stopping) return
      stopping = true
      clearTimeout(timer)
      void Promise.resolve()
        .then(() => terminate(child))
        .then(
          () => finish(error),
          () => finish(error)
        )
    }

    const timer = setTimeout(() => {
      stopProcess(
        new Error(
          `${basename(executable)} timed out after ${options.timeoutMs ?? PROCESS_TIMEOUT_MS}ms.`
        )
      )
    }, options.timeoutMs ?? PROCESS_TIMEOUT_MS)

    abortProcess = () => {
      stopProcess(
        options.signal.reason instanceof Error
          ? options.signal.reason
          : new Error(`${basename(executable)} was aborted.`)
      )
    }
    options.signal?.addEventListener('abort', abortProcess, { once: true })
    if (options.signal?.aborted) abortProcess()

    child.once('error', (error) => {
      if (!stopping) finish(error)
    })
    child.once('exit', (code) => {
      if (stopping) return
      if (code !== 0 && !options.allowNonZero) {
        finish(
          new Error(
            `${basename(executable)} exited with ${code}.\n${stdout}${stderr ? `\n${stderr}` : ''}`
          )
        )
        return
      }
      finish(undefined, code)
    })
  })

const waitFor = async (description, check, timeoutMs = STARTUP_TIMEOUT_MS) => {
  const deadline = Date.now() + timeoutMs
  let lastError
  while (Date.now() < deadline) {
    try {
      const value = await check()
      if (value !== undefined && value !== false) return value
    } catch (error) {
      lastError = error
    }
    await delay(250)
  }
  throw new Error(
    `Timed out waiting for ${description}.${lastError instanceof Error ? ` ${lastError.message}` : ''}`
  )
}

const observeChildExit = (child) =>
  new Promise((resolveExit, rejectExit) => {
    child.once('error', rejectExit)
    child.once('exit', resolveExit)
  })

const observeChildClose = (child) =>
  new Promise((resolveClose, rejectClose) => {
    child.once('error', rejectClose)
    child.once('close', resolveClose)
  })

const waitForShutdownExit = (
  exit,
  child,
  output,
  timeoutMs = SHUTDOWN_TIMEOUT_MS,
  terminate = terminateProcessTree
) =>
  new Promise((resolveExit, rejectExit) => {
    let settled = false
    const finish = (error, code) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (error) rejectExit(error)
      else resolveExit(code)
    }
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      void terminate(child).finally(() => {
        rejectExit(new Error(`Installed app did not exit after shutdown.\n${output()}`))
      })
    }, timeoutMs)
    exit.then(
      (code) => finish(undefined, code),
      (error) => finish(error)
    )
  })

const packagedResourcePaths = (
  installDirectory,
  { includeWslPreview = true, executableName = APP_EXECUTABLE } = {}
) => {
  const resources = join(installDirectory, 'resources')
  const prismaEngine = existsSync(join(resources, 'backend.asar'))
    ? join(
        resources,
        'backend.asar.unpacked',
        'resources',
        'prisma-client',
        'query_engine-windows.dll.node'
      )
    : join(resources, 'backend', 'resources', 'prisma-client', 'query_engine-windows.dll.node')
  return [
    join(installDirectory, executableName),
    join(resources, 'app.asar'),
    join(resources, 'micromamba.exe'),
    ...(includeWslPreview
      ? [join(resources, 'notebook-network-sandbox', 'wsl2', 'manifest.json')]
      : []),
    ...(existsSync(join(resources, 'backend.asar')) ? [join(resources, 'backend.asar')] : []),
    prismaEngine
  ]
}

const resolveInstalledExecutable = async (installDirectory) => {
  for (const executableName of [APP_EXECUTABLE, LEGACY_APP_EXECUTABLE]) {
    const executable = join(installDirectory, executableName)
    if (await pathExists(executable)) return executable
  }
  throw new Error(`Installed application executable is missing from ${installDirectory}.`)
}

const packagedMcpRuntime = async (installDirectory, env) => {
  const resources = join(installDirectory, 'resources')
  // Upgrade certification also exercises released installers from before backend extraction.
  const entries = await readdir(resources)
  if (entries.includes('backend.asar')) {
    const executable = join(installDirectory, APP_EXECUTABLE)
    const entryPath = join(resources, 'backend.asar', 'out', 'backend', 'index.cjs')
    const archive = join(resources, 'backend.asar')
    await access(executable)
    if ((await stat(archive)).isDirectory()) await access(entryPath)
    else extractFile(archive, join('out', 'backend', 'index.cjs'))
    return { executable, entryPath, env: { ...env, ELECTRON_RUN_AS_NODE: '1' } }
  }
  if (!entries.includes('backend')) {
    return {
      executable: join(installDirectory, APP_EXECUTABLE),
      entryPath: join(resources, 'app.asar', 'out', 'main', 'index.js'),
      env: { ...env, ELECTRON_RUN_AS_NODE: '1' }
    }
  }
  const executable = join(resources, 'node-runtime', 'node.exe')
  const entryPath = join(resources, 'backend', 'out', 'backend', 'index.cjs')
  await Promise.all([access(executable), access(entryPath)])
  const nodeEnv = { ...env, OPEN_SCIENCE_HOST_PACKAGED: '1' }
  delete nodeEnv.ELECTRON_RUN_AS_NODE
  return { executable, entryPath, env: nodeEnv }
}

const stringEnvironment = (environment) =>
  Object.fromEntries(Object.entries(environment).filter((entry) => typeof entry[1] === 'string'))

const listenOnPipe = (server, socketPath) =>
  new Promise((resolveListen, rejectListen) => {
    const onError = (error) => rejectListen(error)
    server.once('error', onError)
    server.listen(socketPath, () => {
      server.off('error', onError)
      resolveListen()
    })
  })

const closeServer = (server) =>
  new Promise((resolveClose, rejectClose) => {
    server.close((error) => (error ? rejectClose(error) : resolveClose()))
  })

const readJsonBody = async (request) => {
  let body = ''
  request.setEncoding('utf8')
  for await (const chunk of request) body += chunk
  return JSON.parse(body)
}

const sendJson = (response, statusCode, payload) => {
  response.writeHead(statusCode, { 'content-type': 'application/json' })
  response.end(JSON.stringify(payload))
}

const assertPackagedArtifactScope = (params, requireWriteOperationId) => {
  if (
    Object.entries(RPC_SMOKE_ARTIFACT_SCOPE).some(
      ([key, expectedValue]) => params[key] !== expectedValue
    ) ||
    (requireWriteOperationId &&
      !/^artifact-write-[0-9a-f]{64}$/.test(params.writeOperationId ?? ''))
  ) {
    throw new Error('Unexpected packaged Artifact write scope.')
  }
}

const packagedArtifactSmokeVersion = (workspace, fileBytes, checksum) => ({
  id: 'installer-smoke-version',
  artifactId: 'installer-smoke-artifact',
  versionId: 'installer-smoke-version',
  versionNumber: 1,
  checksum,
  createdAt: new Date(0).toISOString(),
  projectId: 'installer-smoke-project',
  sessionId: 'installer-smoke-session',
  runId: 'installer-smoke-artifact-run',
  name: 'windows-rpc-smoke.txt',
  path: join(workspace, 'windows-rpc-smoke.txt'),
  fileUrl: 'file:///windows-rpc-smoke.txt',
  mimeType: 'text/plain',
  size: fileBytes,
  mtimeMs: 0,
  producerRunId: 'installer-smoke-shell-run'
})

const packagedArtifactSmokeRpcResult = (body, workspace, artifactRpcContract = 'save') => {
  const params = body.params ?? {}
  const fileBytes = Buffer.byteLength(RPC_SMOKE_CONTENT)
  const checksum = createHash('sha256').update(RPC_SMOKE_CONTENT).digest('hex')
  if (body.method === 'artifactSaveVersion') {
    if (artifactRpcContract !== 'save') {
      throw new Error('Packaged Artifact save requests require the save RPC contract.')
    }
    assertPackagedArtifactScope(params, true)
    if (
      Object.entries(RPC_SMOKE_SAVE_PROVENANCE).some(
        ([key, expectedValue]) => params[key] !== expectedValue
      ) ||
      params.filename !== 'windows-rpc-smoke.txt' ||
      params.contentType !== 'text/plain' ||
      params.producerRunId !== 'installer-smoke-shell-run' ||
      !isDeepStrictEqual(params.source, RPC_SMOKE_INLINE_SOURCE)
    ) {
      throw new Error('Unexpected packaged Artifact save request.')
    }
    return packagedArtifactSmokeVersion(workspace, fileBytes, checksum)
  }
  if (body.method === 'artifactReserveWrite') {
    if (artifactRpcContract !== 'reservation') {
      throw new Error(
        artifactRpcContract === 'legacy'
          ? 'Legacy packaged Artifact RPC must not reserve a write.'
          : 'Save packaged Artifact RPC must not reserve a write.'
      )
    }
    assertPackagedArtifactScope(params, true)
    if (params.filename !== 'windows-rpc-smoke.txt' || params.fileBytes !== fileBytes) {
      throw new Error('Unexpected packaged Artifact write reservation request.')
    }
    return {
      id: RPC_SMOKE_RESERVATION_ID,
      fileBytes,
      expiresAt: Date.now() + PROCESS_TIMEOUT_MS
    }
  }
  if (body.method === 'artifactCreateVersion') {
    if (artifactRpcContract === 'save') {
      throw new Error(
        'Save packaged Artifact RPC must not create a Version without a save request.'
      )
    }
    assertPackagedArtifactScope(params, true)
    if (artifactRpcContract === 'legacy') {
      if (
        params.resourceReservationId !== undefined ||
        params.resourceSizeBytes !== undefined ||
        params.resourceChecksum !== undefined
      ) {
        throw new Error('Legacy packaged Artifact Version must omit reservation metadata.')
      }
    } else if (
      params.resourceReservationId !== RPC_SMOKE_RESERVATION_ID ||
      params.resourceSizeBytes !== fileBytes ||
      params.resourceChecksum !== checksum
    ) {
      throw new Error('Unexpected packaged Artifact Version reservation metadata.')
    }
    return packagedArtifactSmokeVersion(workspace, fileBytes, checksum)
  }
  if (body.method === 'artifactReleaseWrite') {
    if (artifactRpcContract !== 'reservation') {
      throw new Error(
        artifactRpcContract === 'legacy'
          ? 'Legacy packaged Artifact RPC must not release a write reservation.'
          : 'Save packaged Artifact RPC must not release a write reservation.'
      )
    }
    assertPackagedArtifactScope(params, false)
    if (params.reservationId !== RPC_SMOKE_RESERVATION_ID) {
      throw new Error('Unexpected packaged Artifact reservation release request.')
    }
    return { released: true }
  }
  return undefined
}

const releasedMigrationCountForPhase = (phase, expectedMigrationCount) =>
  phase === 'current' || phase === 'restart' ? expectedMigrationCount : undefined

const toolResultText = (result) =>
  result.content
    .filter((item) => item.type === 'text')
    .map((item) => item.text)
    .join('\n')

const assertToolResult = (toolName, result, expectedText) => {
  const text = toolResultText(result)
  if (result.isError || !text.includes(expectedText)) {
    throw new Error(
      `${toolName} did not return the expected packaged MCP result.${text ? `\n${text}` : ''}`
    )
  }
}

const appendMcpStderr = (error, stderr) => {
  const detail = stderr().trim()
  if (error instanceof Error && detail && !error.message.includes(detail))
    error.message += `\n${detail}`
  return error
}

const connectPackagedMcp = async ({ executable, entryPath, serverArg, env, cwd }) => {
  const transport = new StdioClientTransport({
    command: executable,
    args: [entryPath, serverArg],
    env: stringEnvironment(env),
    cwd,
    stderr: 'pipe'
  })
  let stderr = ''
  transport.stderr?.setEncoding?.('utf8')
  transport.stderr?.on('data', (chunk) => {
    stderr += chunk
  })
  const client = new Client({ name: 'windows-installer-smoke', version: '1.0.0' })
  try {
    await client.connect(transport, { timeout: MCP_REQUEST_TIMEOUT_MS })
  } catch (error) {
    await transport.close().catch(() => undefined)
    throw appendMcpStderr(error, () => stderr)
  }
  return { client, stderr: () => stderr }
}

const runPackagedLocalRpcSmoke = async ({
  installDirectory,
  env,
  artifactRpcContract = 'save'
}) => {
  const root = await mkdtemp(join(env.TEMP, RPC_SMOKE_ROOT_PREFIX))
  const workspace = join(root, 'workspace')
  const artifactStorage = join(root, 'artifacts')
  const currentRunFile = join(root, 'current-run.json')
  const socketPath = `\\\\.\\pipe\\open-science-installer-smoke-${process.pid}-${randomUUID()}`
  const token = randomUUID()
  const methods = []
  const server = createServer(async (request, response) => {
    try {
      if (request.headers.authorization !== `Bearer ${token}`) {
        sendJson(response, 401, { error: 'Unauthorized installer smoke RPC request.' })
        return
      }
      const body = await readJsonBody(request)
      methods.push(body.method)
      if (body.method === 'state') {
        sendJson(response, 200, {
          result: {
            sessionId: 'installer-smoke-session',
            cwd: workspace,
            dataRoot: workspace,
            kernelStatus: 'idle',
            cells: [],
            runs: [],
            environments: []
          }
        })
        return
      }
      if (body.method === 'executeShell') {
        sendJson(response, 200, {
          result: {
            runId: 'installer-smoke-shell-run',
            kernelKind: 'bash',
            status: 'completed',
            exitCode: 0,
            stdout: RPC_SMOKE_CONTENT,
            stderr: '',
            traceback: '',
            outputs: [],
            workingFiles: []
          }
        })
        return
      }
      const artifactResult = packagedArtifactSmokeRpcResult(body, workspace, artifactRpcContract)
      if (artifactResult !== undefined) {
        sendJson(response, 200, { result: artifactResult })
        return
      }
      sendJson(response, 400, { error: `Unexpected installer smoke RPC method: ${body.method}` })
    } catch (error) {
      sendJson(response, 500, {
        error: error instanceof Error ? error.message : String(error)
      })
    }
  })
  let notebookMcp
  let artifactMcp
  let primaryError
  try {
    await Promise.all([
      mkdir(workspace, { recursive: true }),
      mkdir(artifactStorage, { recursive: true })
    ])
    await writeFile(
      currentRunFile,
      JSON.stringify({
        artifactRunId: 'installer-smoke-artifact-run',
        appSessionId: 'installer-smoke-session',
        rootFrameId: 'installer-smoke-root-frame',
        agentFrameId: 'installer-smoke-agent-frame',
        messageBranchId: 'installer-smoke-branch',
        runtimeSegmentId: 'installer-smoke-runtime',
        promptMessageId: 'installer-smoke-prompt',
        notebookSessionId: 'installer-smoke-session',
        rpcCapabilityToken: token
      })
    )
    await listenOnPipe(server, socketPath)

    const {
      executable,
      entryPath,
      env: sharedEnv
    } = await packagedMcpRuntime(installDirectory, env)
    notebookMcp = await connectPackagedMcp({
      executable,
      entryPath,
      serverArg: NOTEBOOK_MCP_SERVER_ARG,
      cwd: workspace,
      env: {
        ...sharedEnv,
        OPEN_SCIENCE_NOTEBOOK_RPC_ENDPOINT: 'http://localhost',
        OPEN_SCIENCE_NOTEBOOK_RPC_SOCKET_PATH: socketPath,
        OPEN_SCIENCE_NOTEBOOK_RPC_TOKEN: token,
        OPEN_SCIENCE_NOTEBOOK_PROJECT_ID: 'installer-smoke-project',
        OPEN_SCIENCE_NOTEBOOK_SESSION_ID: 'installer-smoke-session',
        OPEN_SCIENCE_NOTEBOOK_WORKSPACE_CWD: workspace
      }
    })
    const state = await notebookMcp.client.callTool(
      { name: 'notebook_state', arguments: {} },
      undefined,
      { timeout: MCP_REQUEST_TIMEOUT_MS }
    )
    assertToolResult('notebook_state', state, 'installer-smoke-session')
    const shell = await notebookMcp.client.callTool(
      { name: 'bash_execute', arguments: { command: 'Write-Output windows-rpc-smoke' } },
      undefined,
      { timeout: MCP_REQUEST_TIMEOUT_MS }
    )
    assertToolResult('bash_execute', shell, RPC_SMOKE_CONTENT.trim())

    artifactMcp = await connectPackagedMcp({
      executable,
      entryPath,
      serverArg: ARTIFACT_MCP_SERVER_ARG,
      cwd: workspace,
      env: {
        ...sharedEnv,
        OPEN_SCIENCE_ARTIFACT_STORAGE_ROOT: artifactStorage,
        OPEN_SCIENCE_ARTIFACT_PROJECT_ID: 'installer-smoke-project',
        OPEN_SCIENCE_ARTIFACT_SESSION_ID: 'installer-smoke-session',
        OPEN_SCIENCE_ARTIFACT_CURRENT_RUN_FILE: currentRunFile,
        OPEN_SCIENCE_ARTIFACT_ALLOWED_IMPORT_ROOTS: JSON.stringify([workspace]),
        OPEN_SCIENCE_ARTIFACT_RPC_ENDPOINT: 'http://localhost',
        OPEN_SCIENCE_ARTIFACT_RPC_SOCKET_PATH: socketPath
      }
    })
    const artifact = await artifactMcp.client.callTool(
      {
        name: 'write_artifact_file',
        arguments: {
          filename: 'windows-rpc-smoke.txt',
          mimeType: 'text/plain',
          content: RPC_SMOKE_CONTENT,
          encoding: 'utf8',
          producerRunId: 'installer-smoke-shell-run'
        }
      },
      undefined,
      { timeout: MCP_REQUEST_TIMEOUT_MS }
    )
    assertToolResult('write_artifact_file', artifact, 'installer-smoke-version')

    const expectedMethods =
      artifactRpcContract === 'legacy'
        ? ['state', 'executeShell', 'artifactCreateVersion']
        : artifactRpcContract === 'reservation'
          ? ['state', 'executeShell', 'artifactReserveWrite', 'artifactCreateVersion']
          : ['state', 'executeShell', 'artifactSaveVersion']
    if (JSON.stringify(methods) !== JSON.stringify(expectedMethods)) {
      throw new Error(`Unexpected packaged local RPC sequence: ${methods.join(' -> ')}`)
    }
  } catch (error) {
    const stderr = [notebookMcp?.stderr(), artifactMcp?.stderr()].filter(Boolean).join('\n').trim()
    primaryError = appendMcpStderr(error, () => stderr)
  }
  const cleanupResults = await Promise.allSettled([
    notebookMcp?.client.close(),
    artifactMcp?.client.close(),
    server.listening ? closeServer(server) : undefined,
    rm(root, { force: true, maxRetries: 10, recursive: true, retryDelay: 500 })
  ])
  const cleanupFailure = cleanupResults.find((result) => result.status === 'rejected')
  if (primaryError) throw primaryError
  if (cleanupFailure?.status === 'rejected') throw cleanupFailure.reason
  console.log('Packaged Windows MCP local RPC smoke completed successfully.')
}

const windowsProfileEnvironment = (profileDirectory, baseEnvironment = process.env) => {
  const temporaryDirectory = join(profileDirectory, 'Temp')
  return {
    ...baseEnvironment,
    HOME: profileDirectory,
    USERPROFILE: profileDirectory,
    APPDATA: join(profileDirectory, 'AppData', 'Roaming'),
    LOCALAPPDATA: join(profileDirectory, 'AppData', 'Local'),
    TEMP: temporaryDirectory,
    TMP: temporaryDirectory,
    OPEN_SCIENCE_CONFIG_ROOT: join(profileDirectory, CONFIG_DIRECTORY)
  }
}

const createWslCommandTempEvidence = async ({ ownerRoot, profile, malformed }) => {
  const id = randomUUID()
  const root = join(ownerRoot, `command-${id}`)
  const receipt = join(ownerRoot, `command-${id}.receipt`)
  await mkdir(root, { recursive: true })
  await writeFile(join(root, 'left-by-prior-process'), 'certification')
  await writeFile(
    receipt,
    malformed
      ? 'malformed ownership evidence\n'
      : `v1 command-${id} wsl2 ${encodeURIComponent(profile.profileId)} ${encodeURIComponent(profile.distro)} ${encodeURIComponent(profile.user)}\n`
  )
  return { id, root, receipt }
}

const removeWslCommandTempEvidence = async ({ root, receipt }) => {
  await rm(root, { recursive: true, force: true })
  await rm(receipt, { force: true })
}

const assertPackagedResources = async (installDirectory, { certifyWslPreview = true } = {}) => {
  const executable = await resolveInstalledExecutable(installDirectory)
  for (const path of packagedResourcePaths(installDirectory, {
    includeWslPreview: certifyWslPreview,
    executableName: basename(executable)
  })) {
    if (!(await pathExists(path))) throw new Error(`Packaged Windows resource is missing: ${path}`)
  }
  const resources = join(installDirectory, 'resources')
  const pdfTranslation = await verifyPdfTranslationResources(resources)
  const backendArchive = join(resources, 'backend.asar')
  const prismaRoot = existsSync(backendArchive)
    ? join(resources, 'backend.asar.unpacked', 'resources', 'prisma-client')
    : join(resources, 'backend', 'resources', 'prisma-client')
  const engines = await readdir(prismaRoot)
  const prismaTypes = existsSync(backendArchive)
    ? extractFile(backendArchive, join('resources', 'prisma-client', 'index.d.ts')).toString('utf8')
    : await readFile(join(prismaRoot, 'index.d.ts'), 'utf8')
  if (!/\breadOnly\b/u.test(prismaTypes)) {
    throw new Error(
      `Packaged Prisma Client is missing the required readOnly declaration: ${prismaRoot}. ` +
        'Run `npx prisma generate` and rebuild the desktop installer.'
    )
  }
  const nativeEngines = engines.filter(
    (name) => name.includes('query_engine-') && name.endsWith('.node')
  )
  if (nativeEngines.length !== 1 || nativeEngines[0] !== 'query_engine-windows.dll.node') {
    throw new Error(`Packaged Windows must contain exactly one Prisma engine in ${prismaRoot}.`)
  }
  console.log(JSON.stringify({ event: 'pdf-translation-resources-verified', ...pdfTranslation }))
  if (!certifyWslPreview) return
  const wslManifest = JSON.parse(
    await readFile(
      join(installDirectory, 'resources', 'notebook-network-sandbox', 'wsl2', 'manifest.json'),
      'utf8'
    )
  )
  const expectedWslManifest = JSON.parse(
    await readFile(
      join(
        process.cwd(),
        'packages',
        'notebook-network-sandbox',
        'vendor',
        'wsl2',
        'manifest.json'
      ),
      'utf8'
    )
  )
  if (!isDeepStrictEqual(wslManifest, expectedWslManifest)) {
    throw new Error('Packaged Windows WSL2 sandbox assets are missing or version-mismatched.')
  }
}

const assertPackagedAsar = async (installDirectory, expectedVersion) => {
  const result = await verifyPackagedAsar(join(installDirectory, 'resources', 'app.asar'), {
    expectedVersion
  })
  console.log(JSON.stringify({ event: 'packaged-asar-verified', ...result }))
  return result
}

const upgradeSentinelPath = (configRoot, sentinelName) => join(configRoot, sentinelName)

const writeUpgradeSentinel = async (configRoot, sentinelName) => {
  await mkdir(configRoot, { recursive: true })
  await writeFile(upgradeSentinelPath(configRoot, sentinelName), UPGRADE_SENTINEL_CONTENT, {
    encoding: 'utf8',
    flag: 'wx'
  })
}

const assertUpgradeProfilePreserved = async (configRoot, sentinelName) => {
  let content
  try {
    content = await readFile(upgradeSentinelPath(configRoot, sentinelName), 'utf8')
  } catch {
    throw new Error('The Windows upgrade did not preserve the previous application profile.')
  }
  if (content !== UPGRADE_SENTINEL_CONTENT) {
    throw new Error('The Windows upgrade did not preserve the previous application profile.')
  }
}

const fileSha256 = async (path) =>
  createHash('sha256')
    .update(await readFile(path))
    .digest('hex')

const drillExternalBackupRestore = async ({
  installDirectory,
  env,
  storageRoot,
  expectedVersion,
  expectedMigrationCount,
  onSqliteVersion
}) => {
  const entries = await readdir(storageRoot)
  const backupNames = entries.filter(
    (name) => name.startsWith('open-science.db.before-') && name.endsWith('.backup')
  )
  if (backupNames.length === 0) {
    throw new Error('The migrated database did not retain a pre-migration backup to restore.')
  }
  const candidates = await Promise.all(
    backupNames.map(async (name) => ({
      name,
      path: join(storageRoot, name),
      mtimeMs: (await stat(join(storageRoot, name))).mtimeMs
    }))
  )
  candidates.sort((left, right) => right.mtimeMs - left.mtimeMs)
  const selected = candidates[0]
  const externalDirectory = join(dirname(storageRoot), 'external-backup-rehearsal')
  const externalBackup = join(externalDirectory, 'verified-open-science.backup')
  await mkdir(externalDirectory, { recursive: true })
  await copyFile(selected.path, externalBackup)
  const externalHash = await fileSha256(externalBackup)

  const databasePath = join(storageRoot, 'open-science.db')
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    await rm(`${databasePath}${suffix}`, { force: true })
  }
  await copyFile(externalBackup, databasePath)
  if ((await fileSha256(databasePath)) !== externalHash) {
    throw new Error('The external backup restore copy did not match the verified backup bytes.')
  }

  await launchAndProbe({
    installDirectory,
    expectedVersion,
    env: {
      ...env,
      OPEN_SCIENCE_E2E_STORAGE_ROOT: storageRoot
    },
    verifyLedger: true,
    expectedMigrationCount,
    onSqliteVersion
  })
  await verifyLegacyProjectPreserved(storageRoot)
  if ((await fileSha256(externalBackup)) !== externalHash) {
    throw new Error('The external backup bytes changed during the restore drill.')
  }
  return {
    backupName: selected.name,
    backupSha256: externalHash
  }
}

const createUpgradeProfileGuard = (
  enabled,
  sentinelName = `${UPGRADE_SENTINEL_PREFIX}${randomUUID()}`,
  readLedger = readDatabaseMigrationLedger
) => {
  let previousConfigRoot
  let previousMigrationIds
  let expectDowngradeBlock = false
  let sentinelCreated = false

  const verifyCycle = async (phase, configRoot) => {
    if (!enabled) return
    if (phase === 'previous') {
      previousConfigRoot = configRoot
      await writeUpgradeSentinel(configRoot, sentinelName)
      sentinelCreated = true
      previousMigrationIds = (await readLedger(configRoot))?.map(({ id }) => id)
      return
    }
    if (!previousConfigRoot) {
      throw new Error('The Windows upgrade did not report the previous application config root.')
    }
    if (resolve(previousConfigRoot).toLowerCase() !== resolve(configRoot).toLowerCase()) {
      throw new Error(
        `The Windows upgrade config root changed from ${previousConfigRoot} to ${configRoot}.`
      )
    }
    await assertUpgradeProfilePreserved(configRoot, sentinelName)
    if (phase === 'current' && previousMigrationIds) {
      const currentMigrationIds = (await readLedger(configRoot))?.map(({ id }) => id) ?? []
      expectDowngradeBlock = currentMigrationIds.some((id) => !previousMigrationIds.includes(id))
    }
  }

  const cleanup = async (primaryError) => {
    if (!sentinelCreated || !previousConfigRoot) return
    try {
      await rm(upgradeSentinelPath(previousConfigRoot, sentinelName), { force: true })
      sentinelCreated = false
    } catch (cleanupError) {
      if (!primaryError) throw cleanupError
      const message = cleanupError instanceof Error ? cleanupError.message : String(cleanupError)
      console.warn(`Windows upgrade sentinel cleanup also failed: ${message}`)
    }
  }

  return { cleanup, shouldExpectDowngradeBlock: () => expectDowngradeBlock, verifyCycle }
}

const launchAndProbe = async ({
  installDirectory,
  expectedVersion,
  env,
  legacyConfigRoots,
  verifyLedger = false,
  expectedMigrationCount,
  onSqliteVersion,
  exerciseNotebookRuntime = false
}) => {
  logSmokeStage('launch', 'resolve-executable')
  const executable = await resolveInstalledExecutable(installDirectory)

  logSmokeStage('launch', 'spawn-app', executable)
  const child = spawn(executable, ['--open-science-headless', '--serve=0'], {
    env,
    windowsHide: true
  })
  let stdout = ''
  let stderr = ''
  child.stdout?.setEncoding('utf8')
  child.stderr?.setEncoding('utf8')
  child.stdout?.on('data', (chunk) => {
    stdout += chunk
  })
  child.stderr?.on('data', (chunk) => {
    stderr += chunk
  })
  const output = () => `${stdout}${stderr ? `\n${stderr}` : ''}`
  const exit = observeChildExit(child)

  try {
    logSmokeStage('launch', 'wait-web-service')
    const { endpoint, auth } = await Promise.race([
      waitFor('the installed app web service', async () => {
        return authenticatePackagedAppEndpoint(output(), [
          env.OPEN_SCIENCE_E2E_STORAGE_ROOT,
          ...(legacyConfigRoots ?? [])
        ])
      }),
      exit.then((code) => {
        throw new Error(`Installed app exited before becoming healthy (${code}).\n${output()}`)
      })
    ])
    logSmokeStage('launch', 'bootstrap')
    const response = await fetchWithTimeout(`${endpoint}/api/bootstrap?${auth}`)
    if (!response.ok)
      throw new Error(`Installed app health probe returned HTTP ${response.status}.`)
    const bootstrap = await response.json()
    const configRoot = await readPackagedAppConfigRoot(bootstrap, expectedVersion, {
      auth,
      legacyConfigRoots
    })

    logSmokeStage('launch', 'config-root', configRoot)
    if (exerciseNotebookRuntime) {
      logSmokeStage('launch', 'notebook-environment')
      await runPackagedNotebookEnvironmentSmoke(endpoint, auth)
    }
    // Capture the live tree before Electron's intermediate children exit. Otherwise an injected
    // input-method helper can be orphaned under a parent PID that is no longer queryable.
    let descendantPids = []
    try {
      descendantPids = await captureDescendantProcessIds(child.pid)
    } catch {
      // Best effort: cleanup still retries and reports any remaining locked files.
    }
    logSmokeStage('launch', 'request-shutdown')
    await requestPackagedAppShutdown(endpoint, auth)
    logSmokeStage('launch', 'wait-shutdown-exit')
    const exitCode = await waitForShutdownExit(exit, child, output)
    // Electron can leave an injected input-method helper (for example Sogou's SGTool.exe)
    // behind after a graceful application exit. It keeps files in the isolated profile open,
    // which makes the subsequent smoke-root cleanup time out. Terminate only descendants of
    // this smoke process after the application itself has exited.
    await terminateDescendantProcesses(child.pid, descendantPids)
    if (exitCode !== 0) throw new Error(`Installed app exited with ${exitCode}.\n${output()}`)
    if (verifyLedger) {
      logSmokeStage('launch', 'verify-migration-ledger')
      await verifyDatabaseMigrationLedger(configRoot, expectedMigrationCount)
    }
    logSmokeStage('launch', 'complete')
    if (onSqliteVersion) onSqliteVersion(await readDesktopSqliteVersion(configRoot, child.pid))
    return configRoot
  } catch (error) {
    await terminateProcessTree(child)
    const processOutput = output().trim()
    if (error instanceof Error && processOutput && !error.message.includes(processOutput)) {
      error.message += `\n${processOutput}`
    }
    throw error
  }
}

const assertDatabaseDowngradeBlocked = ({ becameHealthy, output }) => {
  if (becameHealthy) {
    throw new Error(`Ledger-aware downgrade unexpectedly became healthy.\n${output}`)
  }
  if (!/database_newer_than_app|newer version of Open-Science/i.test(output)) {
    throw new Error(
      `Ledger-aware downgrade did not report the expected compatibility error.\n${output}`
    )
  }
}

const assertWsl2RestartCleanupBlocked = ({ becameHealthy, output }) => {
  if (becameHealthy) {
    throw new Error(`Malformed WSL2 receipt unexpectedly became healthy.\n${output}`)
  }
  // Production startup logs intentionally redact exception messages. Pin the failure to the
  // sandbox preparation phase here; the caller separately proves that the malformed evidence was
  // retained and that removing only that evidence makes the same packaged app healthy again.
  if (
    !/notebook-network-sandbox-initialize/i.test(output) ||
    !/sandbox process preparation failed/i.test(output) ||
    !/application startup failed/i.test(output)
  ) {
    throw new Error(`Malformed WSL2 receipt did not fail in sandbox preparation.\n${output}`)
  }
}

const BLOCKED_STARTUP_DIAGNOSTIC =
  /database_newer_than_app|newer version of (?:Open-Science|Soma)|notebook-network-sandbox-initialize|sandbox process preparation failed|application startup failed/i

const launchAndCaptureBlockedStartup = async ({ installDirectory, env, description }) => {
  const configRoots = [env.OPEN_SCIENCE_E2E_STORAGE_ROOT, env.OPEN_SCIENCE_CONFIG_ROOT].filter(
    (value) => typeof value === 'string' && value.length > 0
  )
  let mainLogPath
  let mainLogOffset = 0
  for (const configRoot of configRoots) {
    const candidate = join(configRoot, 'logs', 'main.log')
    const info = await stat(candidate).catch(() => undefined)
    if (!info?.isFile()) continue
    mainLogPath = candidate
    mainLogOffset = info.size
    break
  }
  const child = spawn(
    join(installDirectory, APP_EXECUTABLE),
    ['--open-science-headless', '--serve=0'],
    { env, windowsHide: true }
  )
  let stdout = ''
  let stderr = ''
  let mainLog = ''
  child.stdout?.setEncoding('utf8')
  child.stderr?.setEncoding('utf8')
  child.stdout?.on('data', (chunk) => (stdout += chunk))
  child.stderr?.on('data', (chunk) => (stderr += chunk))
  const processOutput = () => `${stdout}${stderr ? `\n${stderr}` : ''}`
  const output = () => `${processOutput()}${mainLog ? `\n${mainLog}` : ''}`
  const refreshMainLog = async () => {
    if (!mainLogPath) return
    const contents = await readFile(mainLogPath).catch(() => undefined)
    if (contents) mainLog = contents.subarray(mainLogOffset).toString('utf8')
  }
  const close = observeChildClose(child)
  let closed = false
  let closeError
  void close.then(
    () => {
      closed = true
    },
    (error) => {
      closeError = error
      closed = true
    }
  )

  try {
    await waitFor(description, async () => {
      await refreshMainLog()
      return closed ||
        parsePackagedAppEndpoint(processOutput()) !== undefined ||
        BLOCKED_STARTUP_DIAGNOSTIC.test(mainLog || processOutput())
        ? true
        : undefined
    })
    if (closeError) throw closeError
    await refreshMainLog()
    if (!closed) await terminateProcessTree(child)
    return {
      becameHealthy: parsePackagedAppEndpoint(processOutput()) !== undefined,
      output: output()
    }
  } catch (error) {
    await terminateProcessTree(child)
    const detail = output().trim()
    throw detail && error instanceof Error && !error.message.includes(detail)
      ? new Error(`${error.message}\n${detail}`, { cause: error })
      : error
  }
}

const launchAndExpectDatabaseBlocked = async ({ installDirectory, env }) => {
  assertDatabaseDowngradeBlocked(
    await launchAndCaptureBlockedStartup({
      installDirectory,
      env,
      description: 'the ledger-aware downgrade to block'
    })
  )
}

const launchAndExpectWsl2RestartCleanupBlocked = async ({ installDirectory, env }) => {
  assertWsl2RestartCleanupBlocked(
    await launchAndCaptureBlockedStartup({
      installDirectory,
      env,
      description: 'the malformed WSL2 restart receipt to fail closed'
    })
  )
}

// Leaves a healthy packaged process running so the next silent installer must handle the real
// executable/process lock. The caller owns termination if installation fails.
const launchForProcessLock = async ({
  installDirectory,
  expectedVersion,
  env,
  legacyConfigRoots
}) => {
  const executable = await resolveInstalledExecutable(installDirectory)
  const child = spawn(executable, ['--open-science-headless', '--serve=0'], {
    env,
    windowsHide: true
  })
  let stdout = ''
  let stderr = ''
  child.stdout?.setEncoding('utf8')
  child.stderr?.setEncoding('utf8')
  child.stdout?.on('data', (chunk) => (stdout += chunk))
  child.stderr?.on('data', (chunk) => (stderr += chunk))
  const output = () => `${stdout}${stderr ? `\n${stderr}` : ''}`
  const exit = observeChildExit(child)
  try {
    const { endpoint, auth } = await Promise.race([
      waitFor('the process-lock app web service', async () =>
        authenticatePackagedAppEndpoint(output(), [
          env.OPEN_SCIENCE_E2E_STORAGE_ROOT,
          ...(legacyConfigRoots ?? [])
        ])
      ),
      exit.then((code) => {
        throw new Error(`Process-lock app exited before becoming healthy (${code}).\n${output()}`)
      })
    ])
    const response = await fetchWithTimeout(`${endpoint}/api/bootstrap?${auth}`)
    if (!response.ok)
      throw new Error(`Process-lock app bootstrap returned HTTP ${response.status}.`)
    const bootstrap = await response.json()
    if (bootstrap.appVersion !== expectedVersion || bootstrap.platform !== 'win32') {
      throw new Error(`Unexpected process-lock app bootstrap: ${JSON.stringify(bootstrap)}`)
    }
    return { child, exit, output }
  } catch (error) {
    await terminateProcessTree(child)
    throw error
  }
}

const installApplication = async (installer, installDirectory, env, run = runProcess) => {
  const started = performance.now()
  try {
    await run(installer, ['/S', `/D=${installDirectory}`], {
      env,
      timeoutMs: INSTALLER_TIMEOUT_MS
    })
  } finally {
    const entries = await readdir(installDirectory).catch(() => [])
    const archive = await stat(join(installDirectory, 'resources', 'app.asar')).catch(
      () => undefined
    )
    console.log(
      JSON.stringify({
        installer: basename(installer),
        elapsedMs: Math.round(performance.now() - started),
        installedEntries: entries,
        archiveBytes: archive?.size ?? 0
      })
    )
  }
}

const logSmokeStage = (phase, stage, detail = '') => {
  console.log(
    JSON.stringify({
      event: 'installer-smoke-stage',
      phase,
      stage,
      ...(detail ? { detail } : {}),
      elapsedMs: Math.round(performance.now())
    })
  )
}

const installAndProbe = async ({
  installer,
  installDirectory,
  phase,
  reuseInstallation = false,
  env,
  legacyConfigRoots,
  artifactRpcContract,
  expectedMigrationCount,
  onSqliteVersion
}) => {
  console.log(
    `Smoke testing ${phase} ${reuseInstallation ? 'installed app' : 'installer'}: ${basename(installer)}`
  )
  if (!reuseInstallation) {
    logSmokeStage(phase, 'install')
    await installApplication(installer, installDirectory, env)
  }
  logSmokeStage(phase, 'verify-install-identity')
  await assertWindowsInstallIdentity({
    installDirectory,
    expectedVersion: installerVersion(installer),
    env,
    // 1.6.7 and older did not publish InstallLocation. Their absence is expected during the
    // legacy half of an upgrade; the current installer must still provide it below and when
    // installing over a running previous build.
    requireInstallLocation: phase !== 'previous'
  })
  logSmokeStage(phase, 'verify-packaged-resources')
  await assertPackagedResources(installDirectory, {
    certifyWslPreview: phase === 'current' || phase === 'restart'
  })
  logSmokeStage(phase, 'verify-packaged-asar')
  await assertPackagedAsar(installDirectory, installerVersion(installer))
  logSmokeStage(phase, 'verify-micromamba')
  await runProcess(join(installDirectory, 'resources', 'micromamba.exe'), ['--version'], { env })
  if (phase === 'current') {
    logSmokeStage(phase, 'run-local-rpc-smoke')
    await runPackagedLocalRpcSmoke({ installDirectory, env, artifactRpcContract })
  }
  logSmokeStage(phase, 'launch-installed-app')
  return launchAndProbe({
    installDirectory,
    expectedVersion: installerVersion(installer),
    env,
    legacyConfigRoots,
    verifyLedger: phase !== 'previous',
    expectedMigrationCount,
    onSqliteVersion,
    exerciseNotebookRuntime: phase === 'current'
  })
}

const installOverRunningApp = async ({
  installer,
  runningInstaller,
  installDirectory,
  phase,
  env,
  legacyConfigRoots,
  artifactRpcContract,
  launchInstalledApp = true,
  expectedMigrationCount,
  onSqliteVersion
}) => {
  logSmokeStage(phase, 'launch-running-app')
  const running = await launchForProcessLock({
    installDirectory,
    expectedVersion: installerVersion(runningInstaller),
    env,
    legacyConfigRoots
  })
  try {
    logSmokeStage(phase, 'install-over-running-app')
    await installApplication(installer, installDirectory, env)
    logSmokeStage(phase, 'verify-install-identity')
    await assertWindowsInstallIdentity({
      installDirectory,
      expectedVersion: installerVersion(installer),
      env,
      requireInstallLocation: phase !== 'previous' && phase !== 'rollback'
    })
    logSmokeStage(phase, 'wait-running-app-exit')
    await waitForShutdownExit(running.exit, running.child, running.output)
  } catch (error) {
    await terminateProcessTree(running.child)
    throw error
  }

  logSmokeStage(phase, 'verify-packaged-resources')
  await assertPackagedResources(installDirectory, {
    certifyWslPreview: phase === 'current' || phase === 'restart'
  })
  logSmokeStage(phase, 'verify-packaged-asar')
  await assertPackagedAsar(installDirectory, installerVersion(installer))
  logSmokeStage(phase, 'verify-micromamba')
  await runProcess(join(installDirectory, 'resources', 'micromamba.exe'), ['--version'], { env })
  if (phase === 'current') {
    logSmokeStage(phase, 'run-local-rpc-smoke')
    await runPackagedLocalRpcSmoke({ installDirectory, env, artifactRpcContract })
  }
  if (!launchInstalledApp) return undefined
  logSmokeStage(phase, 'launch-installed-app')
  return launchAndProbe({
    installDirectory,
    expectedVersion: installerVersion(installer),
    env,
    legacyConfigRoots,
    verifyLedger: true,
    expectedMigrationCount,
    onSqliteVersion,
    exerciseNotebookRuntime: phase === 'current'
  })
}

const findUninstaller = async (installDirectory) => {
  const names = await readdir(installDirectory)
  const uninstallers = names.filter((name) => /^Uninstall .+\.exe$/i.test(name))
  if (uninstallers.length !== 1) {
    throw new Error(`Expected one Windows uninstaller; found ${uninstallers.length}.`)
  }
  return join(installDirectory, uninstallers[0])
}

const launchUninstallerLockHolder = async (
  installDirectory,
  env,
  spawnProcess = spawn,
  waitForReady = waitFor,
  terminate = terminateProcessTree,
  shareMode = 'None'
) => {
  const uninstaller = await findUninstaller(installDirectory)
  const ready = join(env.TEMP, `installer-smoke-lock-holder-${randomUUID()}.ready`)
  const child = spawnProcess(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      "$stream = [System.IO.File]::Open($env:OPEN_SCIENCE_LOCK_PATH, 'Open', 'Read', $env:OPEN_SCIENCE_LOCK_SHARE); [System.IO.File]::WriteAllText($env:OPEN_SCIENCE_LOCK_READY, 'ready'); [System.Threading.Thread]::Sleep([System.Threading.Timeout]::Infinite)"
    ],
    {
      env: {
        ...env,
        OPEN_SCIENCE_LOCK_PATH: uninstaller,
        OPEN_SCIENCE_LOCK_READY: ready,
        OPEN_SCIENCE_LOCK_SHARE: shareMode
      },
      windowsHide: true
    }
  )
  const exit = observeChildExit(child)
  try {
    await Promise.race([
      waitForReady('the old uninstaller to be write-locked', async () =>
        (await pathExists(ready)) ? true : undefined
      ),
      exit.then((code) => {
        throw new Error(`Uninstaller lock holder exited before becoming ready (${code}).`)
      })
    ])
  } catch (error) {
    await terminate(child)
    throw error
  }
  return { child, uninstaller }
}

// Exercise a registered, working installation rather than an orphaned uninstaller. Read sharing
// lets the old uninstaller be copied and launched, but blocks replacing its original file. A check
// performed only after uninstalling is too late: it leaves the app executable missing on failure.
const drillLockedUpgrade = async ({
  installer,
  installDirectory,
  env,
  executableName = APP_EXECUTABLE
}) => {
  const executable = join(installDirectory, executableName)
  const original = createHash('sha256')
    .update(await readFile(executable))
    .digest('hex')
  const lock = await launchUninstallerLockHolder(
    installDirectory,
    env,
    spawn,
    waitFor,
    terminateProcessTree,
    'Read'
  )
  try {
    const result = await runProcess(installer, ['/S', '--updated', `/D=${installDirectory}`], {
      allowNonZero: true,
      env,
      timeoutMs: 30_000
    })
    if (result.code === 0) throw new Error('Update accepted a write-locked uninstaller target.')
    if (lock.child.exitCode !== null) throw new Error('Update terminated the external lock holder.')
    const remaining = await readFile(executable).catch((cause) => {
      throw new Error('Rejected update removed the previously launchable application.', { cause })
    })
    if (createHash('sha256').update(remaining).digest('hex') !== original) {
      throw new Error('Rejected update replaced the previous application.')
    }
  } finally {
    await terminateProcessTree(lock.child)
  }
}

const drillOrphanedUninstallerLock = async ({ installer, installDirectory, env }) => {
  await mkdir(installDirectory, { recursive: true })
  const staleUninstaller = join(installDirectory, 'Uninstall Soma.exe')
  await copyFile(installer, staleUninstaller)
  const staleUninstallerHash = createHash('sha256')
    .update(await readFile(staleUninstaller))
    .digest('hex')
  const lock = await launchUninstallerLockHolder(installDirectory, env)
  let installResult
  try {
    const writeProbe = await runProcess(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        "try { $stream = [System.IO.File]::Open($env:OPEN_SCIENCE_LOCK_PROBE_PATH, 'Open', 'Write', 'None'); $stream.Dispose(); exit 0 } catch { exit 1 }"
      ],
      {
        allowNonZero: true,
        env: { ...env, OPEN_SCIENCE_LOCK_PROBE_PATH: lock.uninstaller }
      }
    )
    if (writeProbe.code !== 1) {
      throw new Error('Uninstaller lock fixture did not block an independent write handle.')
    }
    installResult = await runProcess(installer, ['/S', `/D=${installDirectory}`], {
      allowNonZero: true,
      env,
      timeoutMs: 30_000
    })
    await delay(250)
    if (lock.child.exitCode !== null) {
      throw new Error(`Installer terminated the external lock holder with ${lock.child.exitCode}.`)
    }
  } catch (error) {
    throw new Error(
      `Installer could not recover the orphaned locked uninstaller at ${lock.uninstaller}.`,
      { cause: error }
    )
  } finally {
    await terminateProcessTree(lock.child)
  }

  const appInstalled = await pathExists(join(installDirectory, APP_EXECUTABLE))
  if (installResult.code !== 0) {
    if (appInstalled) {
      throw new Error('Installer failed after partially extracting the new application.')
    }
    return
  }
  const installedUninstaller = await findUninstaller(installDirectory)
  const installedUninstallerHash = createHash('sha256')
    .update(await readFile(installedUninstaller))
    .digest('hex')
  if (installedUninstallerHash === staleUninstallerHash) {
    throw new Error(
      `Installer reported success without replacing the locked uninstaller at ${installedUninstaller}.`
    )
  }
  if (!appInstalled)
    throw new Error('Installer reported success without installing the application.')
}

const terminateDirectoryProcesses = async (directory, run = runProcess) => {
  const root = `${directory.replace(/[\\/]+$/u, '')}\\`
  const rootLiteral = `'${root.replace(/'/gu, "''")}'`
  await run(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `$root = ${rootLiteral}; Get-CimInstance -ClassName Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith($root, 'CurrentCultureIgnoreCase') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`
    ],
    { allowNonZero: true }
  )
}

const captureDescendantProcessIds = async (parentPid, run = runProcess) => {
  if (!Number.isInteger(parentPid) || parentPid <= 0) return []
  const result = await run(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `$parent = ${parentPid}; $processes = @(Get-CimInstance -ClassName Win32_Process); $ids = [System.Collections.Generic.HashSet[int]]::new(); $frontier = @($parent); while ($frontier.Count -gt 0) { $next = @(); foreach ($id in $frontier) { foreach ($child in @($processes | Where-Object { $_.ParentProcessId -eq $id })) { if ($ids.Add([int]$child.ProcessId)) { $next += [int]$child.ProcessId } } }; $frontier = $next }; ($ids -join ',')`
    ],
    { allowNonZero: true }
  )
  if (result.code !== 0) return []
  return result.stdout
    .split(/[\r\n,]+/u)
    .map((value) => Number.parseInt(value.trim(), 10))
    .filter((value) => Number.isInteger(value) && value > 0)
}

const terminateDescendantProcesses = async (parentPid, capturedIds = [], run = runProcess) => {
  if (!Number.isInteger(parentPid) || parentPid <= 0) return
  const seedIds = [...new Set([parentPid, ...capturedIds])].filter(
    (value) => Number.isInteger(value) && value > 0
  )
  if (seedIds.length === 0) return
  await run(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `$seed = @(${seedIds.join(',')}); $processes = @(Get-CimInstance -ClassName Win32_Process); $targets = [System.Collections.Generic.HashSet[int]]::new(); foreach ($id in $seed) { [void]$targets.Add($id) }; $changed = $true; while ($changed) { $changed = $false; foreach ($process in $processes) { if ($targets.Contains([int]$process.ParentProcessId) -and $targets.Add([int]$process.ProcessId)) { $changed = $true } } }; $targets | ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }`
    ],
    { allowNonZero: true }
  )
}

const uninstallAndVerify = async (installDirectory, env) => {
  const uninstaller = await findUninstaller(installDirectory)
  const installedPaths = [...packagedResourcePaths(installDirectory), uninstaller]
  await terminateDirectoryProcesses(installDirectory)
  const result = await runProcess(uninstaller, ['/S', '/KEEP_APP_DATA'], {
    allowNonZero: true,
    env
  })
  await terminateDirectoryProcesses(installDirectory)
  await waitFor('the installed application files to be removed', async () => {
    const pathsRemain = (await Promise.all(installedPaths.map(pathExists))).some(Boolean)
    if (pathsRemain) return undefined
    if (!(await pathExists(installDirectory))) return true
    return (await readdir(installDirectory)).length === 0 || undefined
  })
  await assertWindowsUninstallIdentity({ env })
  if (result.code !== 0) {
    console.warn(`Uninstaller reported ${result.code} after removing the application files.`)
  }
}

const parseArguments = (argv) => {
  const valueFor = (name) => {
    const index = argv.indexOf(name)
    return index === -1 ? undefined : argv[index + 1]
  }
  const installerDirectory = valueFor('--installer-dir')
  if (!installerDirectory)
    throw new Error(
      'Usage: --installer-dir <path> [--previous-installer-dir <path>] [--artifact-rpc-contract <legacy|reservation|save>] [--expected-migration-count <count>] [--retain-installation] [--wsl-certification-distro <name> --wsl-certification-user <name>]'
    )
  const artifactRpcContractIndex = argv.indexOf('--artifact-rpc-contract')
  const artifactRpcContract =
    artifactRpcContractIndex === -1 ? 'save' : argv[artifactRpcContractIndex + 1]
  if (
    artifactRpcContract !== 'legacy' &&
    artifactRpcContract !== 'reservation' &&
    artifactRpcContract !== 'save'
  ) {
    throw new Error('Artifact RPC contract must be legacy, reservation, or save.')
  }
  const expectedMigrationCountIndex = argv.indexOf('--expected-migration-count')
  const expectedMigrationCountValue =
    expectedMigrationCountIndex === -1 ? undefined : argv[expectedMigrationCountIndex + 1]
  if (
    expectedMigrationCountIndex !== -1 &&
    (expectedMigrationCountValue === undefined || !/^[1-9]\d*$/.test(expectedMigrationCountValue))
  ) {
    throw new Error('Expected migration count must be a positive integer.')
  }
  const expectedMigrationCount =
    expectedMigrationCountValue === undefined ? undefined : Number(expectedMigrationCountValue)
  if (expectedMigrationCount !== undefined && !Number.isSafeInteger(expectedMigrationCount)) {
    throw new Error('Expected migration count must be a positive safe integer.')
  }
  const scenario = valueFor('--scenario')
  if (scenario !== undefined && scenario !== ORPHANED_UNINSTALLER_LOCK_SCENARIO) {
    throw new Error(`Unsupported Windows installer smoke scenario: ${scenario}`)
  }
  const wslCertificationDistro = valueFor('--wsl-certification-distro')
  const wslCertificationUser = valueFor('--wsl-certification-user')
  if (Boolean(wslCertificationDistro) !== Boolean(wslCertificationUser)) {
    throw new Error(
      '--wsl-certification-distro and --wsl-certification-user must be provided together.'
    )
  }
  const safeWslIdentity = /^[A-Za-z0-9._-]{1,128}$/u
  if (
    (wslCertificationDistro && !safeWslIdentity.test(wslCertificationDistro)) ||
    (wslCertificationUser && !safeWslIdentity.test(wslCertificationUser))
  ) {
    throw new Error('WSL2 certification identities contain unsupported characters.')
  }
  return {
    installerDirectory: resolve(installerDirectory),
    previousInstallerDirectory: valueFor('--previous-installer-dir')
      ? resolve(valueFor('--previous-installer-dir'))
      : undefined,
    artifactRpcContract,
    expectedMigrationCount,
    scenario,
    retainInstallation: argv.includes('--retain-installation'),
    ...(wslCertificationDistro && wslCertificationUser
      ? {
          wslCertificationProfile: {
            profileId: 'packaged-preview-v1',
            distro: wslCertificationDistro,
            user: wslCertificationUser
          }
        }
      : {})
  }
}

class SmokeRootCleanupTimeoutError extends Error {
  constructor(root, timeoutMs) {
    super(
      `Temporary installer smoke root cleanup exceeded ${timeoutMs}ms and was left for the host: ${root}`
    )
    this.name = 'SmokeRootCleanupTimeoutError'
  }
}

const withCleanupTimeout = async (operation, timeoutMs, onTimeout) => {
  let timer
  try {
    return await Promise.race([
      operation,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(onTimeout()), timeoutMs)
        timer.unref?.()
      })
    ])
  } finally {
    clearTimeout(timer)
  }
}

const removeSmokeRoot = async (root) => {
  if (!win32.basename(root).startsWith(SMOKE_ROOT_PREFIX)) {
    throw new Error(`Refusing to remove unexpected smoke root: ${root}`)
  }
  await releaseSmokeRootInputMethodLocks(root)
  await rm(root, { force: true, maxRetries: 10, recursive: true, retryDelay: 500 })
}

// Sogou's SGTool.exe is injected into some Electron/Chromium processes. Its daemon may outlive
// the application, reparent itself, and keep a log open under the isolated USERPROFILE. Killing
// every SGTool process would disrupt the operator's input method, so use only PID evidence that
// SGTool itself wrote into this exact smoke root. The process name is re-checked before stopping.
const smokeRootInputMethodPids = async (root) => {
  const pids = new Set()
  const visit = async (directory, relativeDirectory) => {
    let entries
    try {
      entries = await readdir(directory, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const path = join(directory, entry.name)
      const relative = relativeDirectory ? `${relativeDirectory}/${entry.name}` : entry.name
      if (entry.isDirectory()) {
        await visit(path, relative)
        continue
      }
      const normalized = relative.replaceAll('\\', '/')
      if (!normalized.includes('/AppData/LocalLow/SogouPY/')) continue
      for (const segment of normalized.split('/')) {
        if (/^\d+$/u.test(segment)) pids.add(Number.parseInt(segment, 10))
      }
      const filePid = /^(?:SGTool|helper)_(\d+)\.log$/iu.exec(entry.name)?.[1]
      if (filePid) pids.add(Number.parseInt(filePid, 10))
    }
  }
  await visit(root, '')
  return [...pids].filter((pid) => Number.isSafeInteger(pid) && pid > 0).sort((a, b) => a - b)
}

const releaseSmokeRootInputMethodLocks = async (root, run = runProcess) => {
  const pids = await smokeRootInputMethodPids(root)
  if (pids.length === 0) return []
  await run(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `$ids = @(${pids.join(',')}); Get-CimInstance -ClassName Win32_Process | Where-Object { $ids -contains [int]$_.ProcessId -and $_.Name -eq 'SGTool.exe' } | ForEach-Object { Stop-Process -Id ([int]$_.ProcessId) -Force -ErrorAction SilentlyContinue }`
    ],
    { allowNonZero: true }
  )
  return pids
}

const cleanupSmokeRoot = async (
  root,
  primaryError,
  remove = removeSmokeRoot,
  cleanupTimeoutMs = SMOKE_CLEANUP_TIMEOUT_MS
) => {
  try {
    await withCleanupTimeout(
      Promise.resolve().then(() => remove(root)),
      cleanupTimeoutMs,
      () => new SmokeRootCleanupTimeoutError(root, cleanupTimeoutMs)
    )
  } catch (cleanupError) {
    if (cleanupError instanceof SmokeRootCleanupTimeoutError) {
      if (!primaryError) throw cleanupError
      console.warn(
        `Windows installer smoke temporary root cleanup also timed out: ${cleanupError.message}`
      )
      return
    }
    if (!primaryError) throw cleanupError
    const message = cleanupError instanceof Error ? cleanupError.message : String(cleanupError)
    console.warn(`Windows installer smoke cleanup also failed: ${message}`)
  }
}

const unescapeRegistryExportString = (value) =>
  value.replace(/\\([\\"nr0])/gu, (_match, escaped) => {
    if (escaped === 'n') return '\n'
    if (escaped === 'r') return '\r'
    if (escaped === '0') return '\0'
    return escaped
  })

const registryValue = (output, name) => {
  const line = output
    .split(/\r?\n/u)
    .find((candidate) => new RegExp(`^\\s*${name}\\s+REG_\\w+\\s+`, 'iu').test(candidate))
  if (line) return line.replace(new RegExp(`^\\s*${name}\\s+REG_\\w+\\s+`, 'iu'), '').trim()

  const exportPrefix = `"${name}"=`
  const exported = output
    .split(/\r?\n/u)
    .map((candidate) => candidate.trim())
    .find((candidate) => candidate.startsWith(exportPrefix))
  if (!exported) return undefined
  const value = exported.slice(exportPrefix.length)
  if (value.startsWith('"') && value.endsWith('"')) {
    return unescapeRegistryExportString(value.slice(1, -1))
  }
  if (/^dword:/iu.test(value)) return value.slice('dword:'.length)
  return undefined
}

const executableFromUninstallCommand = (command) => {
  const value = command?.trim()
  if (!value) return undefined
  if (value.startsWith('"')) {
    const close = value.indexOf('"', 1)
    return close > 1 ? value.slice(1, close) : undefined
  }
  return value.split(/\s+/u)[0]
}

const isOwnedSmokePath = (root, candidate) => {
  if (!candidate || !win32.isAbsolute(candidate)) return false
  const relativePath = win32.relative(win32.resolve(root), win32.resolve(candidate))
  return (
    relativePath === '' ||
    (relativePath !== '..' &&
      !relativePath.startsWith(`..${win32.sep}`) &&
      !win32.isAbsolute(relativePath))
  )
}

const readRegistryKey = async (key, run) => {
  const result = await run('reg.exe', ['query', key], { allowNonZero: true })
  if (result.code !== 0) return undefined
  // reg.exe writes through the console code page. A hidden pipe is decoded as UTF-8 here, so
  // non-ASCII paths arrive as replacement characters even though the registry value is intact.
  // Export writes UTF-16LE and gives us a lossless second read without depending on the locale.
  if (!result.stdout.includes('\uFFFD')) return result.stdout
  const directory = await mkdtemp(join(tmpdir(), 'open-science-registry-export-'))
  const exportPath = join(directory, 'key.reg')
  try {
    const exported = await run('reg.exe', ['export', key, exportPath, '/y'], {
      allowNonZero: true
    })
    if (exported.code !== 0) return undefined
    return await readFile(exportPath, 'utf16le')
  } catch {
    return undefined
  } finally {
    await rm(directory, { recursive: true, force: true }).catch(() => undefined)
  }
}

const startMenuShortcutCandidates = (env, shortcutName) => {
  // A smoke run uses an isolated APPDATA. Falling back to the developer's real profile in that
  // case makes a real Soma install look like a leaked shortcut and turns a successful isolated
  // uninstall into a timeout. Only use process.env.APPDATA when the caller supplied no profile.
  const isolatedRoot = env?.APPDATA
  const root =
    typeof isolatedRoot === 'string' && win32.isAbsolute(isolatedRoot)
      ? isolatedRoot
      : process.env.APPDATA
  if (typeof root !== 'string' || !win32.isAbsolute(root)) return []
  return [win32.join(root, 'Microsoft', 'Windows', 'Start Menu', 'Programs', `${shortcutName}.lnk`)]
}

const findExistingStartMenuShortcut = async (env, shortcutName) => {
  for (const candidate of startMenuShortcutCandidates(env, shortcutName)) {
    if (await pathExists(candidate)) return candidate
  }
  return undefined
}

// A silent install must leave the same identity that Windows Settings and enterprise inventory
// read: the current uninstall key, InstallLocation, and the Start-menu link.
export const assertWindowsInstallIdentity = async ({
  installDirectory,
  expectedVersion,
  env = {},
  displayName = APP_DISPLAY_NAME,
  shortcutName = START_MENU_SHORTCUT_NAME,
  requireInstallLocation = true,
  run = runProcess
}) => {
  const uninstallKey = `HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${APP_GUID}`
  const output = await readRegistryKey(uninstallKey, run)
  if (!output) throw new Error(`Windows install did not create ${uninstallKey}.`)
  if (registryValue(output, 'DisplayName') !== displayName) {
    throw new Error(`Windows install has an unexpected DisplayName in ${uninstallKey}.`)
  }
  if (registryValue(output, 'DisplayVersion') !== expectedVersion) {
    throw new Error(`Windows install has an unexpected DisplayVersion in ${uninstallKey}.`)
  }
  const installLocation = registryValue(output, 'InstallLocation')
  if (
    (requireInstallLocation && !installLocation) ||
    (installLocation &&
      win32.resolve(installLocation).toLowerCase() !==
        win32.resolve(installDirectory).toLowerCase())
  ) {
    throw new Error(
      `Windows install published InstallLocation ${JSON.stringify(installLocation)} instead of ${JSON.stringify(installDirectory)}.`
    )
  }
  const shortcut = await findExistingStartMenuShortcut(env, shortcutName)
  if (!shortcut) {
    throw new Error(`Windows install did not create the Start-menu shortcut ${shortcutName}.lnk.`)
  }
  return { uninstallKey, shortcut }
}

export const assertWindowsUninstallIdentity = async ({
  env = {},
  shortcutName = START_MENU_SHORTCUT_NAME,
  run = runProcess
}) => {
  const uninstallKey = `HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${APP_GUID}`
  await waitFor(
    'the Windows uninstall registration and Start-menu shortcut to be removed',
    async () => {
      if (await readRegistryKey(uninstallKey, run)) return undefined
      if (await findExistingStartMenuShortcut(env, shortcutName)) return undefined
      return true
    }
  )
}

const deleteOwnedRegistryKey = async (key, run) => {
  // An uninstaller running concurrently can remove the key between the ownership check and this
  // delete; an absent key already is the cleanup goal. reg.exe localizes its "not found" text, so
  // verify absence with a query instead of matching an English stderr string.
  const result = await run('reg.exe', ['delete', key, '/f'], { allowNonZero: true })
  if (result.code === 0) return
  const remaining = await run('reg.exe', ['query', key], { allowNonZero: true })
  if (remaining.code !== 0) return
  throw new Error(`reg.exe delete exited with ${result.code}.\n${result.stderr}`)
}

const cleanupOwnedSmokeRegistrations = async (root, expectedVersion, { run = runProcess } = {}) => {
  if (!win32.basename(root).startsWith(SMOKE_ROOT_PREFIX)) {
    throw new Error(`Refusing to clean registrations for unexpected smoke root: ${root}`)
  }
  const uninstallKey = `HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${APP_GUID}`
  const uninstallOutput = await readRegistryKey(uninstallKey, run)
  if (uninstallOutput) {
    const uninstallTarget = executableFromUninstallCommand(
      registryValue(uninstallOutput, 'UninstallString')
    )
    const quietUninstallTarget = executableFromUninstallCommand(
      registryValue(uninstallOutput, 'QuietUninstallString')
    )
    const installLocation = registryValue(uninstallOutput, 'InstallLocation')
    const ownedStaleRegistration =
      registryValue(uninstallOutput, 'DisplayName') === APP_DISPLAY_NAME &&
      registryValue(uninstallOutput, 'DisplayVersion') === expectedVersion &&
      (!installLocation || isOwnedSmokePath(root, installLocation)) &&
      isOwnedSmokePath(root, uninstallTarget) &&
      isOwnedSmokePath(root, quietUninstallTarget)
    if (ownedStaleRegistration) await deleteOwnedRegistryKey(uninstallKey, run)
  }

  const installKey = `HKCU\\Software\\${APP_GUID}`
  const installOutput = await readRegistryKey(installKey, run)
  const installLocation = installOutput
    ? registryValue(installOutput, 'InstallLocation')
    : undefined
  if (isOwnedSmokePath(root, installLocation)) {
    await deleteOwnedRegistryKey(installKey, run)
  }
}

const cleanupSmokeRegistrations = async (
  root,
  expectedVersion,
  primaryError,
  cleanup = cleanupOwnedSmokeRegistrations
) => {
  try {
    await cleanup(root, expectedVersion)
  } catch (cleanupError) {
    if (!primaryError) throw cleanupError
    const message = cleanupError instanceof Error ? cleanupError.message : String(cleanupError)
    console.warn(`Windows installer smoke registration cleanup also failed: ${message}`)
  }
}

const SMOKE_REGISTRY_SNAPSHOT_PREFIX = 'open-science-registry-snapshot-'

const smokeRegistrationKeys = () => [
  `HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${APP_GUID}`,
  `HKCU\\Software\\${APP_GUID}`
]

const createSmokeRegistrationSnapshot = async ({
  parentDirectory = tmpdir(),
  run = runProcess
} = {}) => {
  const root = await mkdtemp(join(parentDirectory, SMOKE_REGISTRY_SNAPSHOT_PREFIX))
  const entries = []
  try {
    for (const key of smokeRegistrationKeys()) {
      if (!(await readRegistryKey(key, run))) continue
      const file = join(root, `key-${entries.length}.reg`)
      const exported = await run('reg.exe', ['export', key, file, '/y'], {
        allowNonZero: true
      })
      if (exported.code !== 0) {
        throw new Error(`Could not export Windows registration ${key}.\n${exported.stderr}`)
      }
      entries.push({ key, file })
    }
    return { root, entries }
  } catch (error) {
    await rm(root, { recursive: true, force: true }).catch(() => undefined)
    throw error
  }
}

const isolateSmokeRegistrations = async ({ run = runProcess } = {}) => {
  const removed = []
  for (const key of smokeRegistrationKeys()) {
    if (!(await readRegistryKey(key, run))) continue
    await deleteOwnedRegistryKey(key, run)
    removed.push(key)
  }
  return removed
}

const restoreSmokeRegistrationSnapshot = async (
  snapshot,
  { root, expectedVersion, run = runProcess } = {}
) => {
  if (
    !snapshot?.root ||
    !win32.basename(snapshot.root).startsWith(SMOKE_REGISTRY_SNAPSHOT_PREFIX)
  ) {
    throw new Error('Refusing to restore an unexpected Windows registration snapshot.')
  }
  if (!win32.basename(root).startsWith(SMOKE_ROOT_PREFIX)) {
    throw new Error(`Refusing to restore registrations for unexpected smoke root: ${root}`)
  }
  await cleanupOwnedSmokeRegistrations(root, expectedVersion, { run })
  for (const entry of snapshot.entries) {
    const imported = await run('reg.exe', ['import', entry.file], {
      allowNonZero: true
    })
    if (imported.code !== 0) {
      throw new Error(`Could not restore Windows registration ${entry.key}.\n${imported.stderr}`)
    }
  }
  await rm(snapshot.root, { recursive: true, force: true }).catch(() => undefined)
}

const withIsolatedSmokeRegistrations = async (
  root,
  expectedVersion,
  operation,
  {
    createSnapshot = createSmokeRegistrationSnapshot,
    isolate = isolateSmokeRegistrations,
    restore = restoreSmokeRegistrationSnapshot,
    warn = console.warn
  } = {}
) => {
  const snapshot = await createSnapshot()
  await isolate()
  let primaryError
  let result
  try {
    result = await operation()
  } catch (error) {
    primaryError = error
  }
  try {
    await restore(snapshot, { root, expectedVersion })
  } catch (error) {
    if (!primaryError) primaryError = error
    else {
      warn(
        `Windows installer smoke registration restore also failed: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
    }
  }
  if (primaryError) throw primaryError
  return result
}

const runOrphanedUninstallerLockSmoke = async (installer) => {
  const root = await mkdtemp(join(process.env.RUNNER_TEMP || tmpdir(), SMOKE_ROOT_PREFIX))
  const installDirectory = join(root, 'installed app 程序')
  const profileDirectory = join(root, 'profile 数据 with spaces')
  const env = windowsProfileEnvironment(profileDirectory)
  await Promise.all([
    mkdir(env.APPDATA, { recursive: true }),
    mkdir(env.LOCALAPPDATA, { recursive: true }),
    mkdir(env.TEMP, { recursive: true })
  ])

  let primaryError
  try {
    await withIsolatedSmokeRegistrations(root, installerVersion(installer), () =>
      drillOrphanedUninstallerLock({ installer, installDirectory, env })
    )
  } catch (error) {
    primaryError = error
  }
  await cleanupSmokeRegistrations(root, installerVersion(installer), primaryError)
  await cleanupSmokeRoot(root, primaryError)
  if (primaryError) throw primaryError
  console.log('Windows orphaned-uninstaller lock smoke completed successfully.')
}

const main = async () => {
  if (process.platform !== 'win32') throw new Error('Windows installer smoke requires Windows.')
  assertNoInstallerIdentityOverrides(process.env)
  const options = parseArguments(process.argv.slice(2))
  const currentInstaller = await findSetupInstaller(options.installerDirectory)
  if (options.scenario === ORPHANED_UNINSTALLER_LOCK_SCENARIO) {
    await runOrphanedUninstallerLockSmoke(currentInstaller)
    return
  }
  const previousInstaller = options.previousInstallerDirectory
    ? await findSetupInstaller(options.previousInstallerDirectory)
    : undefined
  const root = await mkdtemp(join(process.env.RUNNER_TEMP || tmpdir(), SMOKE_ROOT_PREFIX))
  const installDirectory = join(root, 'installed app 程序')
  const lockedInstallDirectory = join(root, 'locked uninstaller 程序')
  const profileDirectory = join(root, 'profile 数据 with spaces')
  const certificationStorageRoot = join(root, 'WSL certification data 数据')
  const freshStorageRoot = join(root, 'fresh database 数据 with spaces')
  const legacyStorageRoot = join(root, 'legacy database 数据 with spaces')
  const legacyConfigRoots = [
    win32.join(homedir(), CONFIG_DIRECTORY),
    win32.join(profileDirectory, CONFIG_DIRECTORY)
  ]
  const profileEnvironment = windowsProfileEnvironment(profileDirectory)
  const env = options.wslCertificationProfile
    ? {
        ...profileEnvironment,
        OPEN_SCIENCE_E2E_STORAGE_ROOT: certificationStorageRoot,
        OPEN_SCIENCE_E2E_WSL2_RESTART_CERTIFICATION: '1',
        OPEN_SCIENCE_E2E_WSL2_PROFILE_ID: options.wslCertificationProfile.profileId,
        OPEN_SCIENCE_E2E_WSL2_DISTRO: options.wslCertificationProfile.distro,
        OPEN_SCIENCE_E2E_WSL2_USER: options.wslCertificationProfile.user
      }
    : profileEnvironment
  const upgradeProfileGuard = createUpgradeProfileGuard(Boolean(previousInstaller))
  const sqliteVersions = []
  const onSqliteVersion = (sqliteVersion) => sqliteVersions.push(sqliteVersion)
  await Promise.all([
    mkdir(env.APPDATA, { recursive: true }),
    mkdir(env.LOCALAPPDATA, { recursive: true }),
    mkdir(env.TEMP, { recursive: true }),
    // Windows resolves the Downloads known folder against this isolated USERPROFILE.
    mkdir(join(profileDirectory, 'Downloads'), { recursive: true }),
    ...(options.wslCertificationProfile
      ? [mkdir(certificationStorageRoot, { recursive: true })]
      : [])
  ])

  let primaryError
  try {
    await withIsolatedSmokeRegistrations(root, installerVersion(currentInstaller), async () => {
      await drillOrphanedUninstallerLock({
        installer: currentInstaller,
        installDirectory: lockedInstallDirectory,
        env
      })
      let currentConfigRoot
      let wslRestartCertified = false
      let somaAgentCertified = false
      await executeSmokePlan(
        buildSmokePlan({ currentInstaller, previousInstaller }),
        async (cycle) => {
          const validWslEvidence =
            cycle.phase === 'restart' && options.wslCertificationProfile
              ? currentConfigRoot
                ? await createWslCommandTempEvidence({
                    ownerRoot: join(currentConfigRoot, 'notebook-command-temp'),
                    profile: options.wslCertificationProfile,
                    malformed: false
                  })
                : (() => {
                    throw new Error('WSL2 restart certification has no current application state.')
                  })()
              : undefined
          const configRoot = cycle.runningInstaller
            ? await installOverRunningApp({
                ...cycle,
                installDirectory,
                env,
                legacyConfigRoots,
                artifactRpcContract: options.artifactRpcContract,
                expectedMigrationCount: releasedMigrationCountForPhase(
                  cycle.phase,
                  options.expectedMigrationCount
                ),
                onSqliteVersion: cycle.phase === 'rollback' ? undefined : onSqliteVersion
              })
            : await installAndProbe({
                ...cycle,
                installDirectory,
                env,
                legacyConfigRoots,
                artifactRpcContract: options.artifactRpcContract,
                expectedMigrationCount: releasedMigrationCountForPhase(
                  cycle.phase,
                  options.expectedMigrationCount
                ),
                onSqliteVersion: cycle.phase === 'previous' ? undefined : onSqliteVersion
              })
          if (cycle.phase === 'current' && configRoot) currentConfigRoot = configRoot
          if (cycle.phase === 'current' && !somaAgentCertified) {
            logSmokeStage('current', 'soma-agent-certification')
            await runProcess(
              process.execPath,
              [
                resolve('scripts/soma-agent-windows-certification.mjs'),
                '--app-dir',
                installDirectory
              ],
              {
                cwd: resolve('.'),
                env,
                timeoutMs: 180_000
              }
            )
            somaAgentCertified = true
            console.log('Packaged Soma Agent certification completed successfully.')
          }
          if (validWslEvidence && configRoot && options.wslCertificationProfile) {
            if (
              (await pathExists(validWslEvidence.root)) ||
              (await pathExists(validWslEvidence.receipt))
            ) {
              throw new Error('Packaged WSL2 restart left exact command-temp evidence behind.')
            }
            const malformedEvidence = await createWslCommandTempEvidence({
              ownerRoot: join(configRoot, 'notebook-command-temp'),
              profile: options.wslCertificationProfile,
              malformed: true
            })
            try {
              await launchAndExpectWsl2RestartCleanupBlocked({ installDirectory, env })
              if (
                !(await pathExists(malformedEvidence.root)) ||
                !(await pathExists(malformedEvidence.receipt))
              ) {
                throw new Error('Packaged WSL2 restart removed malformed ownership evidence.')
              }
            } finally {
              await removeWslCommandTempEvidence(malformedEvidence)
            }
            await launchAndProbe({
              installDirectory,
              expectedVersion: installerVersion(currentInstaller),
              env,
              legacyConfigRoots,
              verifyLedger: true,
              expectedMigrationCount: options.expectedMigrationCount,
              onSqliteVersion
            })
            wslRestartCertified = true
            console.log('Packaged WSL2 restart reconciliation smoke completed successfully.')
          }
          if (cycle.phase === 'rollback' && upgradeProfileGuard.shouldExpectDowngradeBlock()) {
            await launchAndExpectDatabaseBlocked({ installDirectory, env })
          }
          if (configRoot) await upgradeProfileGuard.verifyCycle(cycle.phase, configRoot)
          if (cycle.phase === 'previous') {
            await drillLockedUpgrade({ installer: currentInstaller, installDirectory, env })
          }
        }
      )
      if (options.wslCertificationProfile && !wslRestartCertified) {
        throw new Error('Packaged WSL2 restart certification did not run.')
      }
      if (!somaAgentCertified) {
        throw new Error('Packaged Soma Agent certification did not run.')
      }
      const smokeIsolatedDatabase = async (storageRoot, expectLegacyProject) => {
        const isolatedEnv = { ...env, OPEN_SCIENCE_E2E_STORAGE_ROOT: storageRoot }
        for (let launch = 0; launch < 2; launch += 1) {
          const configRoot = await launchAndProbe({
            installDirectory,
            expectedVersion: installerVersion(currentInstaller),
            env: isolatedEnv,
            verifyLedger: true,
            expectedMigrationCount: options.expectedMigrationCount,
            onSqliteVersion
          })
          if (resolve(configRoot).toLowerCase() !== resolve(storageRoot).toLowerCase()) {
            throw new Error('Windows database smoke did not use its isolated storage root.')
          }
        }
        if (expectLegacyProject) await verifyLegacyProjectPreserved(storageRoot)
      }
      await smokeIsolatedDatabase(freshStorageRoot, false)
      await seedLegacyDatabase(legacyStorageRoot)
      await smokeIsolatedDatabase(legacyStorageRoot, true)
      const backupRestore = await drillExternalBackupRestore({
        installDirectory,
        env,
        storageRoot: legacyStorageRoot,
        expectedVersion: installerVersion(currentInstaller),
        expectedMigrationCount: options.expectedMigrationCount,
        onSqliteVersion
      })
      console.log(
        `Windows external backup restore drill completed successfully: ${backupRestore.backupName} (${backupRestore.backupSha256}).`
      )
      await writeDatabaseMigrationCertification({
        output: join(options.installerDirectory, 'database-migration-certification.json'),
        sqliteVersions,
        checks: {
          freshInstall: 'passed',
          legacyAdoption: 'passed',
          reopen: 'passed',
          specialPath: 'passed',
          externalBackupRestore: 'passed'
        }
      })
      if (options.retainInstallation) {
        console.log(
          'Windows installer smoke completed successfully; installation retained for administrator-authorized teardown.'
        )
      } else {
        await uninstallAndVerify(installDirectory, env)
        console.log('Windows installer smoke completed successfully.')
      }
    })
  } catch (error) {
    primaryError = error
  }

  let sentinelCleanupError
  try {
    logSmokeStage('cleanup', 'upgrade-profile')
    await upgradeProfileGuard.cleanup(primaryError)
  } catch (error) {
    sentinelCleanupError = error
  }
  if (!options.retainInstallation || sentinelCleanupError) {
    logSmokeStage('cleanup', 'registrations')
    await cleanupSmokeRegistrations(
      root,
      installerVersion(currentInstaller),
      primaryError ?? sentinelCleanupError
    )
    logSmokeStage('cleanup', 'temporary-root')
    await cleanupSmokeRoot(root, primaryError ?? sentinelCleanupError)
    logSmokeStage('cleanup', 'complete')
  } else {
    console.log(`Windows installer smoke retained isolated root: ${root}`)
  }
  if (primaryError) throw primaryError
  if (sentinelCleanupError) throw sentinelCleanupError
}

export const assertNoInstallerIdentityOverrides = (
  env = process.env
) => {
  const configured = INSTALLER_IDENTITY_OVERRIDE_ENV.filter(
    (name) => typeof env[name] === 'string' && env[name].trim().length > 0
  )
  if (configured.length === 0) return
  throw new Error(
    `Installer identity is compiled into the NSIS package and cannot be overridden by ${configured.join(', ')}. Unset these variables; the smoke harness isolates registrations by snapshot and restore.`
  )
}

const invokedAsScript =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href
if (invokedAsScript) {
  void main().then(
    () => process.exit(0),
    (error) => {
      console.error(error)
      process.exit(1)
    }
  )
}

export {
  authenticatePackagedAppEndpoint,
  assertPackagedAsar,
  assertDatabaseDowngradeBlocked,
  assertWsl2RestartCleanupBlocked,
  assertPackagedResources,
  assertUpgradeProfilePreserved,
  buildSmokePlan,
  cleanupSmokeRoot,
  cleanupOwnedSmokeRegistrations,
  cleanupSmokeRegistrations,
  createSmokeRegistrationSnapshot,
  captureDescendantProcessIds,
  createUpgradeProfileGuard,
  createWslCommandTempEvidence,
  drillLockedUpgrade,
  drillOrphanedUninstallerLock,
  executeSmokePlan,
  fetchWithTimeout,
  findSetupInstaller,
  installerVersion,
  launchUninstallerLockHolder,
  launchAndCaptureBlockedStartup,
  launchAndExpectDatabaseBlocked,
  installAndProbe,
  installApplication,
  isolateSmokeRegistrations,
  launchAndProbe,
  packagedArtifactSmokeRpcResult,
  packagedMcpRuntime,
  observeChildClose,
  parseArguments,
  packagedResourcePaths,
  resolveInstalledExecutable,
  parsePackagedAppEndpoint,
  readPackagedAppConfigRoot,
  requestPackagedAppShutdown,
  restoreSmokeRegistrationSnapshot,
  runPackagedNotebookEnvironmentSmoke,
  removeWslCommandTempEvidence,
  releasedMigrationCountForPhase,
  releaseSmokeRootInputMethodLocks,
  runProcess,
  startMenuShortcutCandidates,
  terminateDirectoryProcesses,
  terminateDescendantProcesses,
  terminateProcessTree,
  uninstallAndVerify,
  waitFor,
  waitForShutdownExit,
  withIsolatedSmokeRegistrations,
  windowsProfileEnvironment,
  writeUpgradeSentinel
}
