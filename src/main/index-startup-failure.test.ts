import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { CredentialIdentityError } from './credential-identity/selection'
import { DATABASE_STARTUP_CHANNELS } from '../shared/database-startup'

// Exercise the real production entry up to the process boundary. Database/runtime failures belong
// to Node's startup owner; Electron must not construct a second store while handling those failures.
const f = vi.hoisted(() => {
  const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
  return {
    log,
    ready: false,
    lock: true,
    fail: undefined as unknown,
    leaseRelease: vi.fn(),
    select: vi.fn(),
    validate: vi.fn(),
    inventory: vi.fn(() => [Buffer.from('synthetic-profile-ciphertext')]),
    key: vi.fn(),
    launch: vi.fn(),
    connect: vi.fn(),
    lifecycle: vi.fn(),
    diagnostics: vi.fn(),
    completedStartup: vi.fn(),
    windowsStartup: vi.fn(),
    acquireGuard: vi.fn(),
    closeGuard: vi.fn(),
    verifyRecovery: vi.fn(async () => {}),
    report: vi.fn(async () => undefined),
    app: {
      isPackaged: false,
      setName: vi.fn(),
      setPath: vi.fn(),
      setAppLogsPath: vi.fn(),
      quit: vi.fn(),
      exit: vi.fn(),
      on: vi.fn(),
      once: vi.fn(),
      removeListener: vi.fn(),
      getPath: vi.fn(() => '/test/home'),
      getAppPath: () => '/test/app',
      getVersion: () => 'test',
      getLocale: () => 'en',
      getPreferredSystemLanguages: () => ['en'],
      commandLine: { getSwitchValue: () => '', appendSwitch: vi.fn() },
      isReady: (): boolean => false,
      whenReady: vi.fn(async () => {}),
      requestSingleInstanceLock: vi.fn(() => true),
      releaseSingleInstanceLock: vi.fn()
    },
    dialog: { showErrorBox: vi.fn(), showMessageBox: vi.fn() },
    protocol: { registerSchemesAsPrivileged: vi.fn(), handle: vi.fn() },
    handlers: new Map<string, (...args: unknown[]) => unknown>()
  }
})
vi.mock('electron', () => ({
  app: f.app,
  dialog: f.dialog,
  protocol: f.protocol,
  BrowserWindow: { getAllWindows: () => [], fromWebContents: () => null },
  Menu: { getApplicationMenu: () => null, setApplicationMenu: vi.fn(), buildFromTemplate: vi.fn() },
  Notification: {},
  crashReporter: { start: vi.fn() },
  ipcMain: {
    handle: (channel: string, listener: (...args: unknown[]) => unknown) => {
      f.handlers.set(channel, listener)
    },
    removeHandler: (channel: string) => {
      f.handlers.delete(channel)
    },
    on: vi.fn()
  },
  nativeImage: {},
  nativeTheme: {},
  net: { fetch: vi.fn() },
  powerMonitor: {},
  session: {
    defaultSession: { protocol: f.protocol },
    fromPartition: () => ({ protocol: f.protocol })
  }
}))
vi.mock('./update/windows-update-handoff', async (original) => ({
  ...(await original<typeof import('./update/windows-update-handoff')>()),
  resolveWindowsUpdateStartup: f.windowsStartup
}))
vi.mock('./config-instance-guard', () => ({
  acquireConfigInstanceGuard: f.acquireGuard
}))
vi.mock('./diagnostics/desktop-health-reporter', () => ({
  createDesktopHealthReporter: () => ({
    installationId: 'test-installation',
    reportStartup: vi.fn(),
    recordUpdateInstallStarted: vi.fn(),
    flush: vi.fn(async () => undefined)
  })
}))
vi.mock('./security/profile-acl', () => ({ hardenProfileAcl: vi.fn() }))
vi.mock('./system-boot-identity', () => ({
  prefetchSystemBootIdentity: vi.fn(async () => 'test-boot')
}))
vi.mock('./desktop-recovery-readiness', () => ({
  verifyDesktopRecoveryReadiness: f.verifyRecovery
}))
vi.mock('./runtime-metadata', () => ({ configureRuntimeMetadata: vi.fn() }))
vi.mock('./ipc-handler-registry', () => ({
  configureIpcHandlerRegistry: vi.fn(),
  ipcMainHandle: (name: string, fn: (...args: unknown[]) => unknown) => f.handlers.set(name, fn)
}))
vi.mock('./runtime-ownership', () => ({
  acquireCredentialBootstrapLease: () => ({ release: f.leaseRelease })
}))
vi.mock('./settings/credential-store-mode', () => ({
  configureCredentialStore: vi.fn(),
  getCredentialStore: () => 'os'
}))
vi.mock('./credential-identity/bootstrap', () => ({
  selectStartupCredentialIdentity: f.select,
  prepareCredentialValidation: f.validate
}))
vi.mock('./credential-identity/node-cipher', () => ({ initializeNodeWindowsProfileKey: f.key }))
vi.mock('./credential-identity/ciphertext-inventory', () => ({
  readCredentialCiphertexts: f.inventory
}))
vi.mock('./storage/electron-profile', () => ({
  resolveBootstrapConfigRoot: () => '/test/config',
  resolveElectronProfile: () => '/test/profile'
}))
vi.mock('./desktop-runtime-launcher', () => ({
  desktopBackendPaths: () => ({ command: '/test/node', entry: '/test/backend.cjs' }),
  startOrAttachDesktopBackend: f.launch
}))
vi.mock('./desktop-runtime-client', () => ({ connectDesktopRuntime: f.connect }))
vi.mock('./desktop-runtime-electron-adapter', () => ({
  installDesktopRuntimeElectronAdapter: () => ({ uninstall: vi.fn() })
}))
vi.mock('./cli-install/ipc', () => ({
  createCliCommandOwner: () => ({ ensureCurrent: vi.fn() }),
  registerCliInstallIpcHandlers: vi.fn()
}))
vi.mock('./update/create-strategy', () => ({ createUpdateStrategy: vi.fn() }))
vi.mock('./update/ipc', () => ({ registerUpdateIpcHandlers: vi.fn() }))
vi.mock('./update/scheduler', () => ({ startUpdateScheduler: vi.fn() }))
vi.mock('./runtime-network-electron', () => ({ installElectronNetwork: vi.fn() }))
vi.mock('./renderer-broadcast-electron', () => ({ installElectronBroadcast: vi.fn() }))
vi.mock('./mac-installation', () => ({
  isReadOnlyMacInstallation: () => false,
  showMacInstallationGuidance: vi.fn()
}))
vi.mock('./desktop-native-electron', () => ({ createDesktopNativeHandler: vi.fn() }))
vi.mock('@aipoch/diagnostics/node', async (original) => ({
  ...(await original<typeof import('@aipoch/diagnostics/node')>()),
  createLogger: () => f.log,
  flushLogs: vi.fn(async () => {}),
  writeFatalLogSync: vi.fn()
}))
vi.mock('./diagnostics/startup', () => ({
  initializeApplicationDiagnostics: () => {
    f.diagnostics()
    return { log: f.log, operation: { phase: vi.fn(), complete: f.completedStartup } }
  },
  reportApplicationStartupFailure: f.report
}))
vi.mock('./crash-diagnostics', () => ({
  installChildProcessGoneLogging: vi.fn(),
  startLocalCrashReporting: vi.fn()
}))
vi.mock('./renderer-diagnostics', () => ({
  registerRendererDiagnosticsIpc: vi.fn(),
  createRendererFailureReporter: vi.fn()
}))
vi.mock('@electron-toolkit/utils', () => ({ electronApp: { setAppUserModelId: vi.fn() } }))
vi.mock('../../resources/icon.png?asset', () => ({ default: 'icon' }))
vi.mock('../../resources/icon-dark.png?asset', () => ({ default: 'icon' }))
vi.mock('../../resources/icon-light.ico?asset', () => ({ default: 'icon' }))
vi.mock('../../resources/icon-dark.ico?asset', () => ({ default: 'icon' }))
vi.mock('../../resources/trayTemplate.png?asset', () => ({ default: 'icon' }))
vi.mock('../../resources/tray-light.ico?asset', () => ({ default: 'icon' }))
vi.mock('../../resources/tray-dark.ico?asset', () => ({ default: 'icon' }))
vi.mock('../../resources/tray.png?asset', () => ({ default: 'icon' }))
vi.mock('./windows', () => ({
  createMainWindow: vi.fn(() => ({ once: vi.fn(), show: vi.fn() })),
  configureMainWindow: vi.fn(),
  isMainWindow: vi.fn()
}))
vi.mock('./window-shortcuts', () => ({
  applyInterfaceScaleShortcut: vi.fn(),
  installWindowShortcuts: vi.fn()
}))
vi.mock('./window-ipc', () => ({
  registerWindowCloseIpcHandler: vi.fn(),
  registerWindowZoomIpcHandler: vi.fn()
}))
vi.mock('./windows-titlebar', () => ({ registerWindowsTitleBarIpc: vi.fn() }))
vi.mock('./window-find-ipc', () => ({ registerWindowFindIpcHandlers: vi.fn() }))
vi.mock('./app-icon', () => ({ createAppIconController: vi.fn(), buildAppIconPreviews: vi.fn() }))
vi.mock('./tray', () => ({
  createAppTray: vi.fn(),
  refreshAppTrayLocale: vi.fn(),
  refreshAppTrayNavigation: vi.fn(),
  setTrayIconVariant: vi.fn()
}))
vi.mock('./notifications/electron-wiring', () => ({
  createDesktopNotificationHandler: () => ({ handle: vi.fn(), dispose: vi.fn() })
}))
vi.mock('./notifications/desktop-attention', () => ({
  createDesktopAttentionController: () => ({ request: vi.fn(), clear: vi.fn() })
}))
vi.mock('./notifications/desktop-badge', () => ({
  createDesktopBadgeAdapter: () => ({ setCount: vi.fn() }),
  createWindowsBadgeBitmap: vi.fn()
}))
vi.mock('./notifications/unread-task-ipc', () => ({
  registerUnreadTaskIpc: () => ({ confirmSessionVisible: vi.fn(), dispose: vi.fn() })
}))
vi.mock('./window-close-confirm', () => ({ createElectronCloseConfirm: vi.fn() }))
vi.mock('./app-lifecycle', () => ({ installAppLifecycle: f.lifecycle }))
vi.mock('./session-persistence/renderer-flush', () => ({
  createElectronSessionPersistenceFlush: vi.fn(),
  notifyRendererSessionPersistenceFlushAborted: vi.fn(),
  rendererSessionPersistenceFlushBlocksShutdown: vi.fn()
}))
vi.mock('./system-lifecycle-adapters', () => ({
  installSystemLifecycleAdapters: () => ({
    installPowerMonitorListeners: vi.fn(),
    bindWindow: vi.fn()
  })
}))
vi.mock('./office-preview/office-preview-runtime-protocol', () => ({
  OFFICE_PREVIEW_RUNTIME_SCHEME_CONFIG: { scheme: 'runtime' },
  registerOfficePreviewRuntimeProtocol: vi.fn()
}))

beforeEach(() => {
  vi.resetModules()
  vi.clearAllMocks()
  f.ready = false
  f.windowsStartup.mockResolvedValue(undefined)
  f.app.isPackaged = false
  f.acquireGuard.mockReset()
  f.closeGuard.mockReset()
  f.closeGuard.mockResolvedValue(undefined)
  f.handlers.clear()
  f.select.mockReturnValue({ backend: 'mac-keychain', appName: 'Open-Science (DEV)', exists: true })
  f.validate.mockReturnValue(vi.fn())
  f.app.isReady = () => f.ready
  f.app.whenReady.mockImplementation(async () => {
    f.ready = true
  })
  f.app.requestSingleInstanceLock.mockReturnValue(true)
  f.launch.mockRejectedValue(new Error('authenticated backend refused the connection'))
  vi.spyOn(process, 'on').mockImplementation(() => process)
})
afterEach(() => vi.restoreAllMocks())

it.each(['mac-keychain', 'windows-dpapi'] as const)(
  'completes %s identity preflight before yielding to Electron, without acquiring business ownership',
  async (backend) => {
    f.select.mockReturnValue({ backend, appName: 'Open-Science (DEV)', exists: true })
    await import('./index')
    await vi.waitFor(() => expect(f.app.exit).toHaveBeenCalledWith(1))
    expect(f.inventory).toHaveBeenCalledWith({
      configRoot: '/test/config',
      profilePath: '/test/profile'
    })
    expect(f.validate).toHaveBeenCalledWith(
      expect.objectContaining({ backend }),
      { configRoot: '/test/config', profilePath: '/test/profile' },
      [Buffer.from('synthetic-profile-ciphertext')]
    )
    expect(f.leaseRelease.mock.invocationCallOrder[0]).toBeLessThan(
      f.app.whenReady.mock.invocationCallOrder[0]
    )
    expect(f.key).toHaveBeenCalledTimes(backend === 'windows-dpapi' ? 1 : 0)
    if (backend === 'windows-dpapi')
      expect(f.key.mock.invocationCallOrder[0]).toBeLessThan(
        f.app.whenReady.mock.invocationCallOrder[0]
      )
    expect(f.launch).toHaveBeenCalledWith(
      expect.objectContaining({
        configRoot: '/test/config',
        command: '/test/node',
        entry: '/test/backend.cjs',
        credentialInventory: [Buffer.from('synthetic-profile-ciphertext')]
      })
    )
    expect(f.report).toHaveBeenCalledWith(
      expect.objectContaining({
        error: expect.objectContaining({ message: 'authenticated backend refused the connection' })
      })
    )
  }
)
it('releases credential preflight and exits without yielding or initializing the profile after recovery failure', async () => {
  f.validate.mockImplementationOnce(() => {
    throw new CredentialIdentityError('windows-profile-key-unavailable')
  })
  await import('./index')
  expect(f.app.exit).toHaveBeenCalledWith(1)
  expect(f.leaseRelease).toHaveBeenCalledOnce()
  expect(f.app.whenReady).not.toHaveBeenCalled()
  expect(f.key).not.toHaveBeenCalled()
  expect(f.launch).not.toHaveBeenCalled()
  expect(f.diagnostics).not.toHaveBeenCalled()
  expect(f.log.error.mock.invocationCallOrder[0]).toBeLessThan(
    f.dialog.showErrorBox.mock.invocationCallOrder[0]
  )
})
it('selects the requested profile before checking its single-instance lock', async () => {
  let selectedPaths: unknown
  f.app.requestSingleInstanceLock.mockImplementation(() => {
    selectedPaths = f.app.setPath.mock.calls.map((call) => [...call])
    return false
  })
  await import('./index')
  expect(selectedPaths).toEqual([
    ['userData', '/test/profile'],
    ['sessionData', '/test/profile']
  ])
  expect(f.inventory).not.toHaveBeenCalled()
  expect(f.app.whenReady).not.toHaveBeenCalled()
})
it('a secondary desktop never starts or stops a business runtime', async () => {
  f.app.requestSingleInstanceLock.mockReturnValue(false)
  await import('./index')
  expect(f.app.quit).toHaveBeenCalledOnce()
  expect(f.launch).not.toHaveBeenCalled()
  expect(f.app.whenReady).not.toHaveBeenCalled()
})
it.each([
  { chromiumLock: false, releasesChromiumLock: false },
  { chromiumLock: true, releasesChromiumLock: true }
])(
  'after a Windows config-root conflict still selects the profile and requests the Chromium lock (lock: $chromiumLock)',
  async ({ chromiumLock, releasesChromiumLock }) => {
    const platform = Object.getOwnPropertyDescriptor(process, 'platform')!
    Object.defineProperty(process, 'platform', { value: 'win32' })
    try {
      f.app.isPackaged = true
      f.acquireGuard.mockResolvedValue({ status: 'occupied' })
      f.app.requestSingleInstanceLock.mockReturnValue(chromiumLock)

      await import('./index')
      await vi.waitFor(() => expect(f.app.quit).toHaveBeenCalledOnce())

      expect(f.acquireGuard).toHaveBeenCalledWith({ configRoot: '/test/config' })
      expect(f.app.setPath.mock.calls).toEqual([
        ['userData', '/test/profile'],
        ['sessionData', '/test/profile']
      ])
      expect(f.app.requestSingleInstanceLock).toHaveBeenCalledOnce()
      expect(f.app.setPath.mock.invocationCallOrder[1]).toBeLessThan(
        f.app.requestSingleInstanceLock.mock.invocationCallOrder[0]!
      )
      expect(f.app.requestSingleInstanceLock.mock.invocationCallOrder[0]).toBeLessThan(
        f.app.quit.mock.invocationCallOrder[0]!
      )
      if (releasesChromiumLock) {
        expect(f.app.releaseSingleInstanceLock).toHaveBeenCalledOnce()
        expect(f.app.releaseSingleInstanceLock.mock.invocationCallOrder[0]).toBeLessThan(
          f.app.quit.mock.invocationCallOrder[0]!
        )
      } else {
        expect(f.app.releaseSingleInstanceLock).not.toHaveBeenCalled()
      }
      expect(f.closeGuard).not.toHaveBeenCalled()
      expect(f.select).not.toHaveBeenCalled()
      expect(f.inventory).not.toHaveBeenCalled()
      expect(f.app.whenReady).not.toHaveBeenCalled()
    } finally {
      Object.defineProperty(process, 'platform', platform)
    }
  }
)
it('releases an acquired config-root guard when another process holds this Chromium profile lock', async () => {
  const platform = Object.getOwnPropertyDescriptor(process, 'platform')!
  Object.defineProperty(process, 'platform', { value: 'win32' })
  try {
    f.app.isPackaged = true
    f.acquireGuard.mockResolvedValue({ status: 'acquired', close: f.closeGuard })
    f.app.requestSingleInstanceLock.mockReturnValue(false)

    await import('./index')
    await vi.waitFor(() => expect(f.app.quit).toHaveBeenCalledOnce())

    expect(f.closeGuard).toHaveBeenCalledOnce()
    expect(f.closeGuard.mock.invocationCallOrder[0]).toBeLessThan(
      f.app.quit.mock.invocationCallOrder[0]!
    )
    expect(f.app.releaseSingleInstanceLock).not.toHaveBeenCalled()
    expect(f.select).not.toHaveBeenCalled()
    expect(f.app.whenReady).not.toHaveBeenCalled()
  } finally {
    Object.defineProperty(process, 'platform', platform)
  }
})
it.each(['darwin', 'linux'] as const)(
  'keeps a packaged %s launch running when the config-root guard is unsupported',
  async (platform) => {
    const originalPlatform = Object.getOwnPropertyDescriptor(process, 'platform')!
    Object.defineProperty(process, 'platform', { value: platform })
    try {
      f.app.isPackaged = true
      f.acquireGuard.mockResolvedValue({ status: 'unsupported' })
      const showMainWindow = vi.fn()
      f.lifecycle.mockReturnValue({
        showMainWindow,
        getMainWindow: () => ({ isDestroyed: () => false, isVisible: () => true }),
        isMainWindowHidden: () => false,
        onSystemShutdown: vi.fn()
      })
      const client = {
        ownsRuntime: () => false,
        processId: () => 123,
        runtimeInfo: () => ({ generation: `packaged-${platform}-guard-test` }),
        invokeHost: async () => ({ locale: 'en' }),
        startupState: () => ({ phase: 'checking' }),
        close: vi.fn()
      }
      f.connect.mockResolvedValue(client)
      f.launch.mockResolvedValue({})

      await import('./index')
      await vi.waitFor(() => expect(f.lifecycle).toHaveBeenCalledOnce())

      expect(f.acquireGuard).toHaveBeenCalledWith({ configRoot: '/test/config' })
      expect(f.acquireGuard).toHaveBeenCalledOnce()
      expect(f.app.setPath.mock.calls).toEqual([
        ['userData', '/test/profile'],
        ['sessionData', '/test/profile']
      ])
      expect(f.app.requestSingleInstanceLock).toHaveBeenCalledOnce()
      expect(f.app.quit).not.toHaveBeenCalled()
      expect(f.app.exit).not.toHaveBeenCalled()
      expect(f.closeGuard).not.toHaveBeenCalled()
      expect(f.select).toHaveBeenCalled()
      expect(f.launch).toHaveBeenCalled()

      const secondInstance = f.app.on.mock.calls.find(
        ([event]) => event === 'second-instance'
      )?.[1] as ((event: unknown, argv: string[], cwd: string) => void) | undefined
      expect(secondInstance).toBeTypeOf('function')
      secondInstance?.({}, ['/test/soma', '--serve=44100'], '/test/work')
      expect(showMainWindow).toHaveBeenCalledOnce()
    } finally {
      Object.defineProperty(process, 'platform', originalPlatform)
    }
  }
)
it('keeps a packaged Windows launch running when this process acquires the config-root guard', async () => {
  const originalPlatform = Object.getOwnPropertyDescriptor(process, 'platform')!
  Object.defineProperty(process, 'platform', { value: 'win32' })
  try {
    f.app.isPackaged = true
    f.acquireGuard.mockResolvedValue({ status: 'acquired', close: f.closeGuard })
    f.lifecycle.mockReturnValue({
      showMainWindow: vi.fn(),
      getMainWindow: () => ({ isDestroyed: () => false, isVisible: () => true }),
      isMainWindowHidden: () => false,
      onSystemShutdown: vi.fn()
    })
    const client = {
      ownsRuntime: () => false,
      processId: () => 123,
      runtimeInfo: () => ({ generation: 'packaged-win32-guard-test' }),
      invokeHost: async () => ({ locale: 'en' }),
      startupState: () => ({ phase: 'checking' }),
      close: vi.fn()
    }
    f.connect.mockResolvedValue(client)
    f.launch.mockResolvedValue({})

    await import('./index')
    await vi.waitFor(() => expect(f.lifecycle).toHaveBeenCalledOnce())

    expect(f.acquireGuard).toHaveBeenCalledOnce()
    expect(f.app.requestSingleInstanceLock).toHaveBeenCalledOnce()
    expect(f.app.releaseSingleInstanceLock).not.toHaveBeenCalled()
    expect(f.app.quit).not.toHaveBeenCalled()
    expect(f.closeGuard).not.toHaveBeenCalled()
    expect(f.select).toHaveBeenCalled()
    expect(f.launch).toHaveBeenCalled()
  } finally {
    Object.defineProperty(process, 'platform', originalPlatform)
  }
})
it('flushes startup diagnostics before presenting a post-ready failure and exiting', async () => {
  let finish!: () => void
  f.report.mockImplementationOnce(
    () =>
      new Promise<undefined>((resolve) => {
        finish = () => resolve(undefined)
      })
  )
  await import('./index')
  await vi.waitFor(() => expect(f.report).toHaveBeenCalledOnce())
  expect(f.dialog.showErrorBox).not.toHaveBeenCalled()
  expect(f.app.exit).not.toHaveBeenCalled()
  finish()
  await vi.waitFor(() => expect(f.app.exit).toHaveBeenCalledWith(1))
})

it.each(['win32', 'linux', 'darwin'] as const)(
  'keeps a window reachable after canceling disconnected native quit without a tray (%s)',
  async (platform) => {
    const originalPlatform = Object.getOwnPropertyDescriptor(process, 'platform')!
    Object.defineProperty(process, 'platform', { value: platform })
    try {
      const destroyedWindow = { isDestroyed: () => true }
      const showMainWindow = vi.fn()
      f.lifecycle.mockReturnValue({
        showMainWindow,
        getMainWindow: () => destroyedWindow,
        isMainWindowHidden: () => false,
        onSystemShutdown: vi.fn()
      })
      const client = {
        ownsRuntime: () => false,
        processId: () => 123,
        runtimeInfo: () => ({ generation: 'disconnected-quit-test' }),
        invokeHost: async () => ({ locale: 'en' }),
        startupState: () => ({ phase: 'checking' }),
        close: vi.fn()
      }
      let disconnect!: () => void
      f.connect.mockImplementation(async (options) => {
        disconnect = options.onDisconnect
        return client
      })
      f.launch.mockResolvedValue({})
      f.dialog.showMessageBox.mockResolvedValue({ response: 0 })
      await import('./index')
      await vi.waitFor(() => {
        expect(f.report.mock.calls).toEqual([])
        expect(f.lifecycle).toHaveBeenCalledOnce()
      })
      expect(f.app.exit).not.toHaveBeenCalled()
      disconnect()
      const quitListeners = f.app.on.mock.calls.filter(([event]) => event === 'before-quit')
      const onQuit = quitListeners.at(-1)![1]
      const event = { preventDefault: vi.fn() }
      onQuit(event)
      await vi.waitFor(() => expect(f.dialog.showMessageBox).toHaveBeenCalledOnce())
      expect(event.preventDefault).toHaveBeenCalled()
      if (platform === 'darwin') expect(showMainWindow).not.toHaveBeenCalled()
      else await vi.waitFor(() => expect(showMainWindow).toHaveBeenCalledOnce())
      expect(client.close).not.toHaveBeenCalled()
      expect(f.app.exit).not.toHaveBeenCalled()
    } finally {
      Object.defineProperty(process, 'platform', originalPlatform)
    }
  }
)

it('stops the backend it started when quitting from the attach-retry blocked page', async () => {
  const exitHandlers: Array<() => void> = []
  const child = {
    exitCode: null as number | null,
    signalCode: null as string | null,
    kill: vi.fn(() => {
      child.exitCode = 0
      exitHandlers.splice(0).forEach((handler) => handler())
      return true
    }),
    once: vi.fn((event: string, handler: () => void) => {
      if (event === 'exit') exitHandlers.push(handler)
    })
  }
  f.launch.mockResolvedValue({ startedProcess: child })
  f.connect.mockRejectedValue(new Error('control could not be confirmed'))
  await import('./index')
  await vi.waitFor(() => expect(f.handlers.size).toBeGreaterThan(0))
  const hold = f.app.on.mock.calls.find(([event]) => event === 'before-quit')![1]
  await vi.waitFor(() => {
    const event = { preventDefault: vi.fn() }
    hold(event)
    expect(child.kill).toHaveBeenCalled()
  })
  await vi.waitFor(() => expect(f.app.exit).toHaveBeenCalledWith(0))
  expect(child.kill.mock.invocationCallOrder[0]).toBeLessThan(
    f.app.exit.mock.invocationCallOrder[0]
  )
})

it('rejects a missing update configuration before selecting a fallback profile or credentials', async () => {
  const platform = Object.getOwnPropertyDescriptor(process, 'platform')!
  Object.defineProperty(process, 'platform', { value: 'win32' })
  try {
    f.windowsStartup.mockRejectedValue(new Error('Missing update request'))
    await import('./index')
    await vi.waitFor(() => expect(f.app.exit).toHaveBeenCalledWith(1))
    expect(f.app.setPath).not.toHaveBeenCalled()
    expect(f.select).not.toHaveBeenCalled()
    expect(f.launch).not.toHaveBeenCalled()
  } finally {
    Object.defineProperty(process, 'platform', platform)
  }
})

it('allows a normal relaunch after confirmed upgrade to read newly committed data settings', async () => {
  const platform = Object.getOwnPropertyDescriptor(process, 'platform')!
  Object.defineProperty(process, 'platform', { value: 'win32' })
  try {
    const oldOptions = {
      configRoot: '/test/config',
      profilePath: '/test/profile',
      dataRoot: '/test/old-data',
      port: 44100,
      host: '127.0.0.1',
      credentialStore: 'file'
    }
    f.windowsStartup.mockResolvedValue({ startupOptions: oldOptions, confirmed: true })
    f.lifecycle.mockReturnValue({
      showMainWindow: vi.fn(),
      getMainWindow: () => ({ isDestroyed: () => false, isVisible: () => true }),
      isMainWindowHidden: () => false,
      onSystemShutdown: vi.fn()
    })
    const client = {
      ownsRuntime: () => false,
      processId: () => 123,
      runtimeInfo: () => ({
        generation: 'migrated-data',
        startupOptions: { ...oldOptions, dataRoot: '/test/new-data' }
      }),
      invokeHost: async () => ({ locale: 'en' }),
      startupState: () => ({ phase: 'checking' }),
      close: vi.fn()
    }
    f.connect.mockResolvedValue(client)
    f.launch.mockResolvedValue({})
    await import('./index')
    await vi.waitFor(() => expect(f.lifecycle).toHaveBeenCalledOnce())
    await vi.waitFor(() => expect(f.completedStartup).toHaveBeenCalled())
    expect(f.verifyRecovery).not.toHaveBeenCalled()
    expect(f.launch).toHaveBeenCalledWith(
      expect.objectContaining({
        configRoot: oldOptions.configRoot,
        profilePath: oldOptions.profilePath,
        args: ['--credential-store=file', '--serve=44100']
      })
    )
    expect(f.app.exit).not.toHaveBeenCalled()
  } finally {
    Object.defineProperty(process, 'platform', platform)
  }
})

it('quits from the pre-ready database gate without waiting for a renderer flush', async () => {
  f.lifecycle.mockReturnValue({
    showMainWindow: vi.fn(),
    getMainWindow: () => ({ isDestroyed: () => false, isVisible: () => true }),
    isMainWindowHidden: () => false,
    onSystemShutdown: vi.fn()
  })
  const client = {
    ownsRuntime: () => true,
    processId: () => 123,
    runtimeInfo: () => ({ generation: 'startup-quit' }),
    invokeHost: async () => ({ locale: 'en' }),
    startupState: () => ({ phase: 'checking' }),
    close: vi.fn(),
    quit: vi.fn(async () => undefined)
  }
  f.connect.mockResolvedValue(client)
  f.launch.mockResolvedValue({})

  await import('./index')
  await vi.waitFor(() => expect(f.lifecycle).toHaveBeenCalledOnce())

  await f.handlers.get(DATABASE_STARTUP_CHANNELS.quit)?.()

  await vi.waitFor(() => expect(client.quit).toHaveBeenCalledOnce())
  await vi.waitFor(() => expect(f.app.exit).toHaveBeenCalledWith(0))
})
