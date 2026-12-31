import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, mkdtemp, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { homedir, tmpdir } from 'node:os'
import { basename, join, resolve, win32 } from 'node:path'
import { pathToFileURL } from 'node:url'
import { gunzipSync } from 'node:zlib'

import { dump, load } from 'js-yaml'
import { chromium } from 'playwright'

import {
  cleanupSmokeRoot,
  createSmokeRegistrationSnapshot,
  createUpgradeProfileGuard,
  fetchWithTimeout,
  findSetupInstaller,
  installerVersion,
  installAndProbe,
  isolateSmokeRegistrations,
  launchAndProbe,
  releaseSmokeRootInputMethodLocks,
  resolveInstalledExecutable,
  restoreSmokeRegistrationSnapshot,
  runProcess,
  terminateDirectoryProcesses,
  terminateProcessTree,
  waitFor,
  waitForShutdownExit,
  windowsProfileEnvironment
} from './windows-installer-smoke.mjs'

const UPDATE_TIMEOUT_MS = 180_000
const TEMP_INSTALL_CLEANUP_TIMEOUT_MS = 30_000
const SMOKE_ROOT_PREFIX = 'open-science-installer-smoke-updater-'

const reserveLocalPort = async () => {
  const server = createServer()
  await new Promise((resolveListen, rejectListen) => {
    server.once('error', rejectListen)
    server.listen(0, '127.0.0.1', resolveListen)
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Could not reserve a local port.')
  await new Promise((resolveClose, rejectClose) =>
    server.close((error) => (error ? rejectClose(error) : resolveClose()))
  )
  return address.port
}

const closeCdpBrowser = async (browser) => {
  if (!browser) return
  await Promise.race([
    browser.close().catch(() => undefined),
    new Promise((resolveTimeout) => setTimeout(resolveTimeout, 5_000))
  ])
}

const hardenDirectoryAcl = async (directory) => {
  const identity = [process.env.USERDOMAIN, process.env.USERNAME].filter(Boolean).join('\\')
  if (!identity) throw new Error('Windows test identity is unavailable.')
  const result = await runProcess(
    'icacls.exe',
    [
      directory,
      '/inheritance:r',
      '/grant:r',
      `${identity}:(OI)(CI)F`,
      '*S-1-5-18:(OI)(CI)F',
      '*S-1-5-32-544:(OI)(CI)F'
    ],
    { allowNonZero: true, timeoutMs: 15_000 }
  )
  if (result.code !== 0) {
    throw new Error(`Could not restrict update handoff ACL at ${directory}: ${result.stderr}`)
  }
}

const forceCleanupTemporaryInstallation = async (root) => {
  // Installer/uninstaller behavior is covered by windows-installer-smoke. This certification owns
  // a disposable installation and force-removes it so a hung NSIS uninstaller cannot mask a
  // successfully completed update test.
  try {
    const result = await runProcess(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        'if (Test-Path -LiteralPath $env:OPEN_SCIENCE_UPDATE_CERT_CLEANUP_ROOT) { Remove-Item -LiteralPath $env:OPEN_SCIENCE_UPDATE_CERT_CLEANUP_ROOT -Recurse -Force -ErrorAction Stop }'
      ],
      {
        allowNonZero: true,
        env: {
          ...process.env,
          OPEN_SCIENCE_UPDATE_CERT_CLEANUP_ROOT: root
        },
        timeoutMs: TEMP_INSTALL_CLEANUP_TIMEOUT_MS
      }
    )
    if (result.code !== 0) {
      throw new Error(`PowerShell exited with ${result.code}. ${result.stderr}`.trim())
    }
    if (
      await stat(root).then(
        () => true,
        () => false
      )
    ) {
      throw new Error(`Temporary updater installation still exists after cleanup: ${root}`)
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.warn(`Temporary updater installation cleanup did not complete: ${message}`)
  }
}

const singleFile = async (directory, pattern, description) => {
  const matches = (await readdir(directory))
    .filter((name) => pattern.test(name))
    .map((name) => join(directory, name))
  if (matches.length !== 1) {
    throw new Error(`Expected one ${description} in ${directory}; found ${matches.length}.`)
  }
  return matches[0]
}

const exactFileNamePattern = (name) =>
  new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')

const parseArguments = (argv) => {
  const valueFor = (name) => {
    const index = argv.indexOf(name)
    return index === -1 ? undefined : argv[index + 1]
  }
  const currentDirectory = valueFor('--current-dir')
  const previousDirectory = valueFor('--previous-dir')
  const output = valueFor('--output')
  if (!currentDirectory || !previousDirectory || !output) {
    throw new Error('Usage: --current-dir <path> --previous-dir <path> --output <path>')
  }
  return {
    currentDirectory: resolve(currentDirectory),
    previousDirectory: resolve(previousDirectory),
    output: resolve(output)
  }
}

const buildLocalUpdaterConfig = (source, url) => {
  const parsed = load(source)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Installed app-update.yml is invalid.')
  }
  const updaterCacheDirName = String(parsed.updaterCacheDirName ?? '')
  if (
    !updaterCacheDirName ||
    basename(updaterCacheDirName) !== updaterCacheDirName ||
    updaterCacheDirName === '.' ||
    updaterCacheDirName === '..'
  ) {
    throw new Error('Installed app-update.yml has an unsafe updaterCacheDirName.')
  }
  const config = {
    ...parsed,
    provider: 'generic',
    url,
    channel: 'latest',
    useMultipleRangeRequest: false
  }
  return { source: dump(config, { lineWidth: -1 }), updaterCacheDirName }
}

const parseSingleRange = (header, size) => {
  const match = /^bytes=(\d+)-(\d*)$/.exec(header ?? '')
  if (!match) throw new Error(`Unsupported HTTP range: ${header ?? '<missing>'}`)
  const start = Number(match[1])
  const end = match[2] ? Number(match[2]) : size - 1
  if (
    !Number.isSafeInteger(size) ||
    size < 1 ||
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start < 0
  ) {
    throw new Error(`Invalid HTTP range: ${header}`)
  }
  if (start >= size) return undefined
  if (end < start) throw new Error(`Invalid HTTP range: ${header}`)
  return { start, end: Math.min(end, size - 1) }
}

const rewriteFeedPaths = (source, version, baseUrl = '') => {
  const versioned = source.replace(
    /^(\s*(?:- )?(?:path|url):\s*)(?!https?:|releases\/)([^\s].*)$/gm,
    (_match, prefix, name) => `${prefix}releases/${version}/${name}`
  )
  if (!baseUrl) return versioned
  return versioned.replace(
    /^(\s*(?:- )?(?:path|url):\s*)(releases\/\S+)$/gm,
    (_match, prefix, relativePath) => `${prefix}${baseUrl}/${relativePath}`
  )
}

const startAssetServer = async ({ assets, currentInstallerPath }) => {
  const byRoute = new Map(assets.map(({ path, route }) => [route, path]))
  if (byRoute.size !== assets.length) throw new Error('Updater assets have duplicate routes.')
  const metrics = {
    feedRequests: 0,
    blockmapRequests: 0,
    rangeRequests: 0,
    fullInstallerRequests: 0,
    downloadedInstallerBytes: 0
  }
  const server = createServer((request, response) => {
    void (async () => {
      const pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://127.0.0.1').pathname)
      if (!byRoute.has(pathname)) {
        response.writeHead(404).end()
        return
      }
      const path = byRoute.get(pathname)
      const size = (await stat(path)).size
      const rangeHeader =
        typeof request.headers.range === 'string' ? request.headers.range : undefined

      const transfersBody = request.method !== 'HEAD'
      if (transfersBody && pathname === '/latest.yml') metrics.feedRequests += 1
      if (transfersBody && pathname.endsWith('.blockmap')) metrics.blockmapRequests += 1

      let range
      if (rangeHeader) {
        try {
          range = parseSingleRange(rangeHeader, size)
        } catch {
          response.writeHead(416, { 'Content-Range': `bytes */${size}` }).end()
          return
        }
        if (!range) {
          response.writeHead(416, { 'Content-Range': `bytes */${size}` }).end()
          return
        }
      }

      const start = range?.start ?? 0
      const end = range?.end ?? size - 1
      const length = end - start + 1
      if (transfersBody && path === currentInstallerPath) {
        if (range) metrics.rangeRequests += 1
        else metrics.fullInstallerRequests += 1
        metrics.downloadedInstallerBytes += length
      }

      response.writeHead(range ? 206 : 200, {
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-store',
        'Content-Length': length,
        ...(range ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {})
      })
      if (request.method === 'HEAD') response.end()
      else createReadStream(path, { start, end }).pipe(response)
    })().catch((error) => {
      response.writeHead(500).end(error instanceof Error ? error.message : String(error))
    })
  })
  await new Promise((resolveListen, rejectListen) => {
    server.once('error', rejectListen)
    server.listen(0, '127.0.0.1', resolveListen)
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Updater asset server has no port.')
  return {
    metrics,
    url: `http://127.0.0.1:${address.port}`,
    close: () => {
      server.closeAllConnections()
      return new Promise((resolveClose, rejectClose) =>
        server.close((error) => (error ? rejectClose(error) : resolveClose()))
      )
    }
  }
}

const withTimeout = (promise, description, timeoutMs = UPDATE_TIMEOUT_MS) =>
  new Promise((resolvePromise, rejectPromise) => {
    const timer = setTimeout(
      () => rejectPromise(new Error(`Timed out waiting for ${description}.`)),
      timeoutMs
    )
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolvePromise(value)
      },
      (error) => {
        clearTimeout(timer)
        rejectPromise(error)
      }
    )
  })

const observeChildExit = (child) =>
  new Promise((resolveExit, rejectExit) => {
    child.once('error', rejectExit)
    child.once('exit', resolveExit)
  })

const redactPackagedAppOutput = (output) => output.replace(/([?&]token=)[^\s&#]+/gi, '$1<redacted>')

const windowsPathEquals = (left, right) =>
  resolve(left).replaceAll('\\', '/').toLowerCase() ===
  resolve(right).replaceAll('\\', '/').toLowerCase()

const HANDOFF_RECEIPTS = ['handoff', 'accepted', 'installed', 'ready', 'closed']

const inspectCompletedUpdateHandoff = async ({
  appData,
  expectedVersion,
  applicationPath,
  installerPath
}) => {
  const root = join(appData, 'Open-Science', 'UpdateHandoffs')
  const entries = await readdir(root, { withFileTypes: true }).catch(() => [])
  const matches = []
  for (const entry of entries) {
    if (!entry.isDirectory() || !/^[0-9a-f-]{36}$/i.test(entry.name)) continue
    const directory = join(root, entry.name)
    const request = JSON.parse(
      await readFile(join(directory, 'request.json'), 'utf8').catch(() => 'null')
    )
    if (
      !request ||
      request.operationId !== entry.name ||
      request.targetVersion !== expectedVersion ||
      !windowsPathEquals(request.applicationPath, applicationPath) ||
      !windowsPathEquals(request.installerPath, installerPath)
    )
      continue
    let complete = true
    for (const stage of HANDOFF_RECEIPTS) {
      const expected = `${entry.name}\r\n${stage}\r\n`
      const actual = await readFile(join(directory, `${stage}.receipt`), 'utf8').catch(() => '')
      if (actual !== expected) {
        complete = false
        break
      }
    }
    if (complete) matches.push({ directory, operationId: entry.name })
  }
  if (matches.length > 1) {
    throw new Error(
      `More than one completed update handoff matched the certified installation: ${matches
        .map((match) => match.operationId)
        .join(', ')}`
    )
  }
  return matches[0]
}

const countProcessesAtPath = async (target, run = runProcess) => {
  const result = await run(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `$target = [IO.Path]::GetFullPath($env:OPEN_SCIENCE_PROCESS_PATH); $count = @(Get-CimInstance -ClassName Win32_Process | Where-Object { $_.ExecutablePath -and [String]::Equals([IO.Path]::GetFullPath($_.ExecutablePath), $target, [StringComparison]::OrdinalIgnoreCase) }).Count; [Console]::Out.Write($count)`
    ],
    {
      allowNonZero: true,
      env: { ...process.env, OPEN_SCIENCE_PROCESS_PATH: target },
      timeoutMs: 15_000
    }
  )
  if (result.code !== 0) {
    throw new Error(`Could not inspect processes at ${target}: ${result.stderr || result.stdout}`)
  }
  const count = Number(result.stdout.trim())
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new Error(`Could not parse process count for ${target}: ${result.stdout}`)
  }
  return count
}

const waitForProcessAbsence = (description, target, timeoutMs = 60_000) =>
  waitFor(
    description,
    async () => ((await countProcessesAtPath(target)) === 0 ? true : undefined),
    timeoutMs
  )

const waitForUpdatedAppHealth = ({ configRoot, expectedVersion, timeoutMs = UPDATE_TIMEOUT_MS }) =>
  waitFor(
    'the automatically relaunched updated Soma app',
    async () => {
      const state = JSON.parse(await readFile(join(configRoot, 'web-service.json'), 'utf8'))
      if (state.appVersion !== expectedVersion || !Number.isInteger(state.port) || state.port <= 0)
        return undefined
      const token = (await readFile(join(configRoot, 'web-token'), 'utf8')).trim()
      if (token.length < 32) return undefined
      const endpoint = `http://127.0.0.1:${state.port}`
      const auth = `token=${encodeURIComponent(token)}`
      const response = await fetchWithTimeout(`${endpoint}/api/bootstrap?${auth}`, {}, 15_000)
      if (!response.ok) return undefined
      const bootstrap = await response.json()
      if (bootstrap.appVersion !== expectedVersion || bootstrap.platform !== 'win32')
        return undefined
      if (bootstrap.configRoot && !windowsPathEquals(bootstrap.configRoot, configRoot)) {
        throw new Error(
          `Updated app selected ${bootstrap.configRoot} instead of the preserved ${configRoot}.`
        )
      }
      return { endpoint, auth, bootstrap }
    },
    timeoutMs
  )

// 0.18.0–0.18.2 return the in-flight check snapshot from update:download while the startup
// scheduler still owns check() (notes hydration). Poll until the download actually reaches ready.
const classifyUpdaterDownloadStatus = (downloaded, expectedVersion) => {
  if (!downloaded || typeof downloaded !== 'object') return 'unexpected'
  if (
    downloaded.state === 'ready' &&
    downloaded.applyKind === 'restart' &&
    downloaded.latest === expectedVersion
  ) {
    return 'ready'
  }
  if (downloaded.state === 'error') return 'failed'
  if (downloaded.state === 'checking' || downloaded.state === 'downloading') return 'pending'
  if (downloaded.state === 'available' && downloaded.latest === expectedVersion) return 'pending'
  return 'unexpected'
}

const observeInstaller = ({ installer, env, signal, runProcessImpl = runProcess }) => {
  const { promise: ready, resolve: markReady, reject: failReady } = Promise.withResolvers()
  // Consumers await readiness before applying; handle an early observer exit immediately too.
  void ready.catch(() => undefined)
  const script = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

public static class OpenScienceProcessObserver
{
    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern IntPtr OpenProcess(uint access, bool inheritHandle, uint processId);

    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern uint WaitForSingleObject(IntPtr handle, uint milliseconds);

    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool GetExitCodeProcess(IntPtr handle, out uint exitCode);

    [DllImport("kernel32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool CloseHandle(IntPtr handle);
}
'@
$target = [IO.Path]::GetFullPath($env:OPEN_SCIENCE_INSTALLER_WATCH_TARGET)
# Warm up CIM before acknowledging readiness: starting PowerShell is not enough.
Get-CimInstance -ClassName Win32_Process -Filter "ProcessId = $PID" | Out-Null
[Console]::Out.WriteLine('OPEN_SCIENCE_INSTALLER_OBSERVER_READY')
[Console]::Out.Flush()
$deadline = [DateTime]::UtcNow.AddMinutes(1)
$candidate = $null
$handle = [IntPtr]::Zero
do {
  $candidate = Get-CimInstance -ClassName Win32_Process -Filter "Name = '$([IO.Path]::GetFileName($target).Replace("'", "''"))'" |
    Where-Object {
      $_.ExecutablePath -and
      [String]::Equals([IO.Path]::GetFullPath($_.ExecutablePath), $target, [StringComparison]::OrdinalIgnoreCase)
    } |
    Select-Object -First 1
  if ($candidate) {
    $access = 0x00100000 -bor 0x00001000
    $handle = [OpenScienceProcessObserver]::OpenProcess($access, $false, [uint32]$candidate.ProcessId)
  }
  if ($handle -eq [IntPtr]::Zero) { Start-Sleep -Milliseconds 50 }
} while ($handle -eq [IntPtr]::Zero -and [DateTime]::UtcNow -lt $deadline)
if (-not $candidate) {
  [Console]::Error.Write("The updater installer process did not appear at $target.")
  exit 124
}
if ($handle -eq [IntPtr]::Zero) {
  [Console]::Error.Write("Could not observe updater installer process $($candidate.ProcessId) after retrying.")
  exit 126
}
[Console]::Out.WriteLine('OPEN_SCIENCE_INSTALLER_OBSERVER_ACQUIRED')
[Console]::Out.Flush()
$wait = [OpenScienceProcessObserver]::WaitForSingleObject($handle, 300000)
if ($wait -eq 0x00000102) {
  [OpenScienceProcessObserver]::CloseHandle($handle) | Out-Null
  [Console]::Error.Write("The updater installer process $($candidate.ProcessId) did not exit.")
  exit 125
}
[uint32]$exitCode = 0
if ($wait -ne 0 -or -not [OpenScienceProcessObserver]::GetExitCodeProcess($handle, [ref]$exitCode)) {
  [OpenScienceProcessObserver]::CloseHandle($handle) | Out-Null
  [Console]::Error.Write("Could not read updater installer exit code for process $($candidate.ProcessId).")
  exit 126
}
[OpenScienceProcessObserver]::CloseHandle($handle) | Out-Null
[Console]::Out.Write("installer pid=$($candidate.ProcessId) exit=$exitCode")
exit $exitCode
`.trim()
  const exit = runProcessImpl(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', script],
    {
      allowNonZero: true,
      env: { ...env, OPEN_SCIENCE_INSTALLER_WATCH_TARGET: installer },
      signal,
      timeoutMs: 370_000,
      onStdout: (output) => {
        if (output.split(/\r?\n/).includes('OPEN_SCIENCE_INSTALLER_OBSERVER_READY')) markReady()
      }
    }
  )
  void exit.then(
    (result) =>
      failReady(
        new Error(`Installer observer exited before readiness (${result.code}).\n${result.stderr}`)
      ),
    failReady
  )
  return { ready, exit }
}

const runElectronUpdater = async ({
  executable,
  env,
  expectedVersion,
  expectedInstaller,
  onDownloaded
}) => {
  // Attach only Chromium's renderer debugging protocol. Playwright's Electron launcher also attaches
  // a Node debugger, which can keep the old process alive when quitAndInstall hands off to NSIS.
  const debuggingPort = await reserveLocalPort()
  const child = spawn(executable, [`--remote-debugging-port=${debuggingPort}`], {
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
  const diagnosticOutput = () => redactPackagedAppOutput(output())
  const exit = observeChildExit(child)
  const installerObserver = new AbortController()
  let installerExit
  let browser
  try {
    browser = await Promise.race([
      waitFor(
        'the Electron renderer debugging endpoint',
        async () => {
          try {
            return await chromium.connectOverCDP(`http://127.0.0.1:${debuggingPort}`, {
              timeout: 5_000
            })
          } catch {
            return undefined
          }
        },
        60_000
      ),
      exit.then((code) => {
        throw new Error(
          `Updater app exited before becoming healthy (${code}).\n${diagnosticOutput()}`
        )
      })
    ])
    const pages = browser.contexts().flatMap((context) => context.pages())
    const page = pages.find((candidate) => candidate.url().startsWith('file:')) ?? pages[0]
    if (!page) throw new Error('The updater app did not expose a renderer page.')
    await page.waitForFunction(() => Boolean(window.api?.update), null, { timeout: 60_000 })
    await waitFor(
      'the updater IPC handlers',
      async () => {
        try {
          return await page.evaluate(() => window.api.update.getAppInfo())
        } catch {
          return undefined
        }
      },
      60_000
    )
    await waitFor(
      'the updater app startup gate',
      async () => {
        const startup = await page.evaluate(() => window.api.databaseStartup.getState())
        if (startup.phase === 'ready') return startup
        if (startup.phase === 'blocked' || startup.phase === 'failed') {
          throw new Error(
            `Updater app startup gate did not become ready: ${JSON.stringify(startup)}`
          )
        }
        return undefined
      },
      60_000
    )

    await waitFor(
      'electron-updater check',
      async () => {
        const status = await page.evaluate(() => window.api.update.check())
        if (status.state === 'available' && status.latest === expectedVersion) return status
        if (status.state === 'checking') return undefined
        throw new Error(`Unexpected updater check result: ${JSON.stringify(status)}`)
      },
      UPDATE_TIMEOUT_MS
    )
    await waitFor(
      'electron-updater differential download',
      async () => {
        const status = await page.evaluate(() => window.api.update.download())
        const classification = classifyUpdaterDownloadStatus(status, expectedVersion)
        if (classification === 'ready') return status
        if (classification === 'pending') return undefined
        throw new Error(`Unexpected updater download result: ${JSON.stringify(status)}`)
      },
      UPDATE_TIMEOUT_MS
    )
    const settings = await page.evaluate(() => window.api.settings.getSettings())
    if (settings.agentFrameworkId === 'claude-code') {
      await waitFor(
        'background default research engine preparation',
        async () => {
          const preflight = await page.evaluate(() => window.api.settings.getPreflight())
          return preflight.claudeReady ? preflight : undefined
        },
        10 * 60_000
      )
    }
    await onDownloaded()

    // electron-updater intentionally detaches NSIS, so the app exit is not evidence that the
    // installation handoff finished. Attach a read-only watcher before applying the update to avoid
    // racing the new executable and to retain the real installer exit code when the handoff fails.
    const observer = observeInstaller({
      installer: expectedInstaller,
      env,
      signal: installerObserver.signal
    })
    installerExit = observer.exit
    // The observer starts before update:apply to avoid racing detached NSIS. Mark its rejection as
    // handled immediately; the original promise is still awaited below or during failure cleanup.
    void installerExit.catch(() => undefined)
    await withTimeout(observer.ready, 'installer observer readiness', 60_000)
    const closed = waitForShutdownExit(exit, child, diagnosticOutput)
    await page.evaluate(() => {
      void window.api.update.apply({ relaunch: true })
      return true
    })
    console.log('Electron updater apply was dispatched through renderer IPC.')
    const exitCode = await closed
    if (exitCode !== 0)
      throw new Error(`Updater app exited with ${exitCode}.\n${diagnosticOutput()}`)
    const installerResult = await installerExit
    console.log('Electron updater installer handoff completed.')
    console.log(`Updater installer observation: ${installerResult.stdout}`)
    if (installerResult.code !== 0) {
      throw new Error(
        `Updater installer exited with ${installerResult.code}.${installerResult.stderr ? `\n${installerResult.stderr}` : ''}`
      )
    }
    await closeCdpBrowser(browser)
  } catch (error) {
    installerObserver.abort(
      new Error('Updater installer observation cancelled after updater failure.')
    )
    await closeCdpBrowser(browser)
    await Promise.all([terminateProcessTree(child), installerExit?.catch(() => undefined)])
    const processOutput = diagnosticOutput().trim()
    if (error instanceof Error) {
      error.message = redactPackagedAppOutput(error.message)
      if (processOutput && !error.message.includes(processOutput))
        error.message += `\n${processOutput}`
    }
    throw error
  }
}

const assertDifferentialObservation = (observation) => {
  if (
    observation.feedRequests < 1 ||
    observation.blockmapRequests < 2 ||
    observation.rangeRequests < 1 ||
    observation.fullInstallerRequests !== 0 ||
    observation.downloadedInstallerBytes < 1 ||
    observation.downloadedInstallerBytes >= observation.installerBytes ||
    observation.versionedFeed !== true ||
    observation.previousInstallerCacheVerified !== true ||
    typeof observation.previousVersion !== 'string' ||
    typeof observation.currentVersion !== 'string' ||
    observation.previousVersion === observation.currentVersion
  ) {
    throw new Error(
      `Windows updater did not use a complete differential path: ${JSON.stringify(observation)}`
    )
  }
  return observation
}

const main = async () => {
  if (process.platform !== 'win32')
    throw new Error('Windows updater certification requires Windows.')
  const options = parseArguments(process.argv.slice(2))
  const currentInstaller = await findSetupInstaller(options.currentDirectory)
  const previousInstaller = await findSetupInstaller(options.previousDirectory)
  const currentBlockmap = await singleFile(
    options.currentDirectory,
    exactFileNamePattern(`${basename(currentInstaller)}.blockmap`),
    'current Windows blockmap'
  )
  const previousBlockmap = await singleFile(
    options.previousDirectory,
    exactFileNamePattern(`${basename(previousInstaller)}.blockmap`),
    'previous Windows blockmap'
  )
  const latestFeed = await singleFile(options.currentDirectory, /^latest\.yml$/i, 'latest.yml')
  const currentVersion = installerVersion(currentInstaller)
  const previousVersion = installerVersion(previousInstaller)
  const currentHash = createHash('sha256')
    .update(await readFile(currentInstaller))
    .digest('hex')
    .slice(0, 16)
  if (currentVersion === previousVersion)
    throw new Error('Updater certification needs two versions.')
  const expectedPreviousBlockmap = `${basename(currentInstaller).replaceAll(currentVersion, previousVersion)}.blockmap`
  gunzipSync(await readFile(currentBlockmap))
  gunzipSync(await readFile(previousBlockmap))

  const root = await mkdtemp(join(process.env.RUNNER_TEMP || tmpdir(), SMOKE_ROOT_PREFIX))
  const installDirectory = join(root, 'app')
  const profileDirectory = join(root, 'profile')
  const env = windowsProfileEnvironment(profileDirectory)
  const legacyConfigRoots = [
    win32.join(homedir(), '.open-science'),
    win32.join(profileDirectory, '.open-science')
  ]
  const profileGuard = createUpgradeProfileGuard(true, `updater-${randomUUID()}`)
  await Promise.all([
    mkdir(env.APPDATA, { recursive: true }),
    mkdir(env.LOCALAPPDATA, { recursive: true }),
    mkdir(env.TEMP, { recursive: true })
  ])
  const updateHandoffRoot = join(env.APPDATA, 'Open-Science', 'UpdateHandoffs')
  await mkdir(updateHandoffRoot, { recursive: true })
  await hardenDirectoryAcl(updateHandoffRoot)

  let installed = false
  let assetServer
  let primaryError
  let observation
  let registrationSnapshot
  try {
    registrationSnapshot = await createSmokeRegistrationSnapshot()
    await isolateSmokeRegistrations()
    const previousConfigRoot = await installAndProbe({
      installer: previousInstaller,
      installDirectory,
      phase: 'previous',
      env,
      legacyConfigRoots
    })
    installed = true
    await profileGuard.verifyCycle('previous', previousConfigRoot)

    const localFeed = join(root, 'latest.yml')
    const currentInstallerRoute = `/releases/${currentVersion}/${currentHash}/${basename(currentInstaller)}`
    const currentBlockmapRoute = `/releases/${currentVersion}/${currentHash}/${basename(currentBlockmap)}`
    const previousBlockmapName = basename(previousBlockmap)
    assetServer = await startAssetServer({
      assets: [
        { route: '/latest.yml', path: localFeed },
        { route: currentInstallerRoute, path: currentInstaller },
        { route: currentBlockmapRoute, path: currentBlockmap },
        {
          route: `/releases/${currentVersion}/${basename(currentInstaller)}`,
          path: currentInstaller
        },
        {
          route: `/releases/${currentVersion}/${basename(currentBlockmap)}`,
          path: currentBlockmap
        },
        {
          route: `/releases/${previousVersion}/${previousBlockmapName}`,
          path: previousBlockmap
        },
        {
          route: `/releases/${previousVersion}/${currentHash}/${previousBlockmapName}`,
          path: previousBlockmap
        },
        ...(expectedPreviousBlockmap.toLowerCase() === previousBlockmapName.toLowerCase()
          ? []
          : [
              {
                route: `/releases/${previousVersion}/${expectedPreviousBlockmap}`,
                path: previousBlockmap
              },
              {
                route: `/releases/${previousVersion}/${currentHash}/${expectedPreviousBlockmap}`,
                path: previousBlockmap
              }
            ])
      ],
      currentInstallerPath: currentInstaller
    })
    await writeFile(
      localFeed,
      rewriteFeedPaths(await readFile(latestFeed, 'utf8'), currentVersion, assetServer.url),
      'utf8'
    )
    const updateConfigPath = join(installDirectory, 'resources', 'app-update.yml')
    const updateConfig = buildLocalUpdaterConfig(
      await readFile(updateConfigPath, 'utf8'),
      assetServer.url
    )
    await writeFile(updateConfigPath, updateConfig.source, 'utf8')
    const updaterCache = join(env.LOCALAPPDATA, updateConfig.updaterCacheDirName)
    const cachedInstaller = join(updaterCache, 'installer.exe')
    // electron-builder's NSIS template copies $EXEPATH here during a normal install. Do not seed the
    // cache: observing the real installer-created file proves production differential readiness.
    const [previousInstallerInfo, cachedInstallerInfo] = await Promise.all([
      stat(previousInstaller),
      stat(cachedInstaller)
    ])
    if (cachedInstallerInfo.size !== previousInstallerInfo.size) {
      throw new Error(
        'The previous NSIS install did not retain its installer for differential use.'
      )
    }

    const installerBytes = (await stat(currentInstaller)).size
    const persistObservation = async () => {
      observation = assertDifferentialObservation({
        schemaVersion: 1,
        mode: 'electron-updater-differential',
        previousVersion,
        currentVersion,
        installerBytes,
        ...assetServer.metrics,
        versionedFeed: true,
        previousInstallerCacheVerified: true
      })
      await writeFile(options.output, `${JSON.stringify(observation, null, 2)}\n`, 'utf8')
    }
    const previousExecutable = await resolveInstalledExecutable(installDirectory)
    const pendingInstaller = join(
      env.LOCALAPPDATA,
      updateConfig.updaterCacheDirName,
      'pending',
      basename(currentInstaller)
    )
    await runElectronUpdater({
      executable: previousExecutable,
      env,
      expectedVersion: currentVersion,
      expectedInstaller: pendingInstaller,
      onDownloaded: persistObservation
    })

    const installedExecutable = join(installDirectory, 'soma.exe')
    const [completedHandoff] = await Promise.all([
      waitFor(
        'completed Windows update handoff receipts',
        () =>
          inspectCompletedUpdateHandoff({
            appData: env.APPDATA,
            expectedVersion: currentVersion,
            applicationPath: installedExecutable,
            installerPath: pendingInstaller
          }),
        UPDATE_TIMEOUT_MS
      ),
      waitForUpdatedAppHealth({
        configRoot: previousConfigRoot,
        expectedVersion: currentVersion
      })
    ])
    await waitForProcessAbsence(
      'the update presentation helper to exit normally',
      join(completedHandoff.directory, 'helper.exe'),
      60_000
    )
    await terminateDirectoryProcesses(installDirectory)
    await waitForProcessAbsence(
      'the automatically relaunched Soma process tree to exit',
      installedExecutable,
      60_000
    )
    const currentConfigRoot = await launchAndProbe({
      installDirectory,
      expectedVersion: currentVersion,
      env,
      legacyConfigRoots: [previousConfigRoot]
    })
    await profileGuard.verifyCycle('current', currentConfigRoot)
    observation = {
      ...observation,
      automaticRelaunchVerified: true,
      handoffReceipts: HANDOFF_RECEIPTS,
      helperExitedNormally: true
    }
    await writeFile(options.output, `${JSON.stringify(observation, null, 2)}\n`, 'utf8')
    console.log('Windows electron-updater differential certification completed successfully.')
  } catch (error) {
    primaryError = error
  }

  const cleanupErrors = []
  const cleanup = async (operation) => {
    try {
      await operation()
    } catch (error) {
      cleanupErrors.push(error)
    }
  }
  console.log('Windows updater certification cleanup: terminate app processes')
  await cleanup(() => terminateDirectoryProcesses(installDirectory))
  if (assetServer) {
    console.log('Windows updater certification cleanup: close local feed')
    await cleanup(() => assetServer.close())
  }
  console.log('Windows updater certification cleanup: remove profile guard')
  await cleanup(() => profileGuard.cleanup(primaryError))
  console.log('Windows updater certification cleanup: terminate isolated root processes')
  await cleanup(() => terminateDirectoryProcesses(root))
  console.log('Windows updater certification cleanup: release input method locks')
  await cleanup(() => releaseSmokeRootInputMethodLocks(root))
  if (registrationSnapshot) {
    console.log('Windows updater certification cleanup: restore Windows install registration')
    await cleanup(() =>
      restoreSmokeRegistrationSnapshot(registrationSnapshot, {
        root,
        expectedVersion: currentVersion
      })
    )
  }
  if (installed) {
    console.log('Windows updater certification cleanup: remove temporary install')
    await forceCleanupTemporaryInstallation(root)
  } else {
    console.log('Windows updater certification cleanup: remove temporary root')
    await cleanup(() => cleanupSmokeRoot(root, primaryError ?? cleanupErrors[0]))
  }
  console.log('Windows updater certification cleanup: complete')
  if (primaryError) throw primaryError
  if (cleanupErrors[0]) throw cleanupErrors[0]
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
  assertDifferentialObservation,
  buildLocalUpdaterConfig,
  classifyUpdaterDownloadStatus,
  redactPackagedAppOutput,
  observeInstaller,
  parseArguments,
  parseSingleRange,
  rewriteFeedPaths,
  inspectCompletedUpdateHandoff,
  waitForUpdatedAppHealth
}
