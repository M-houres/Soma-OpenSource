import { randomUUID } from 'node:crypto'
import {
  inspectOwnedCrashpadProcesses,
  inspectOwnedLinuxAppImageLauncher,
  inspectOwnedLinuxZygoteProcesses
} from './update/installation-occupancy'
import type { ChildProcess } from 'node:child_process'
import {
  assertInstallationChannelCertified,
  installationChannelFor,
  usesSupervisedInstall
} from './update/channel-certification'
import { verifyDesktopRecoveryReadiness } from './desktop-recovery-readiness'
import {
  acknowledgeWindowsUpdateReady,
  cleanupWindowsUpdateHandoffs,
  resolveWindowsUpdateStartup,
  waitForWindowsUpdateWindow
} from './update/windows-update-handoff'
import {
  DesktopRuntimeStartupError,
  connectDesktopRuntimeForStartup,
  resolveDesktopInstallationStartup
} from './desktop-startup-recovery'
import { RUNTIME_STARTUP_CHANNELS, type RuntimeStartupState } from '../shared/runtime-startup'
import { projectDiagnosticError } from './session-diagnostics/detail'
import { DesktopBackendStartupError } from './backend-startup'
import { recoverDesktopBackendStartup } from './backend-startup-recovery'
import { createDesktopRecoveryEventBuffer } from './desktop-recovery-event-buffer'
import { createDesktopRuntimeRecovery } from './desktop-runtime-recovery'
import { createDesktopRuntimeAutoReconnect } from './desktop-runtime-auto-reconnect'
import { DESKTOP_RUNTIME_RECOVERY_CHANNELS } from '../shared/desktop-runtime-recovery'
import { deliverDesktopEvent } from './desktop-event-delivery'
import {
  app,
  BrowserWindow,
  Menu,
  Notification,
  crashReporter,
  dialog,
  ipcMain,
  nativeImage,
  nativeTheme,
  net,
  powerMonitor,
  protocol,
  session
} from 'electron'
import type { BaseWindow, MenuItem, MenuItemConstructorOptions, WebContents } from 'electron'
import { dirname, join, resolve } from 'node:path'
import type { InterfaceScaleShortcut } from '../shared/interface-scale'
import type { DatabaseStartupState } from '../shared/database-startup'
import { DATABASE_STARTUP_CHANNELS } from '../shared/database-startup'
import type { SettingsSnapshot } from '../shared/settings'
import type { LocalePreferenceSnapshot } from '../shared/locale'
import { acquireCredentialBootstrapLease, type RuntimeDirectoryLease } from './runtime-ownership'
import { hardenProfileAcl } from './security/profile-acl'
import { createDesktopUpdateIntegration } from './desktop-update-integration'
import { prefetchSystemBootIdentity } from './system-boot-identity'
import { installationRootForEntry } from './update/installation-protection'
import {
  discardPreparedMacInstallation,
  prepareSupervisedMacInstallation,
  prepareSupervisedAppImageInstallation,
  prepareSupervisedDebInstallation,
  launchPreparedMacInstaller,
  type PreparedMacInstallation
} from './update/installation-executor'
import { cancelDebSystemdGate, inspectDebSystemdGate } from './update/deb-systemd-gate'
import { UpdateLifecycleError } from '../shared/update'
import type { RuntimeStartupOptions } from './desktop-runtime-info'
import { CredentialIdentityError } from './credential-identity/selection'
import { credentialRecoveryMessage } from './credential-identity/recovery'
import { currentApplicationShutdownTrigger } from './application-shutdown-trigger'
import { configureRuntimeMetadata } from './runtime-metadata'
import { disableWindowsOcclusionTracking } from './windows-occlusion'
import { configureIpcHandlerRegistry, ipcMainHandle } from './ipc-handler-registry'
import { configureCredentialStore, getCredentialStore } from './settings/credential-store-mode'
import {
  selectStartupCredentialIdentity,
  prepareCredentialValidation
} from './credential-identity/bootstrap'
import { readCredentialCiphertexts } from './credential-identity/ciphertext-inventory'
import { initializeNodeWindowsProfileKey } from './credential-identity/node-cipher'
import { resolveBootstrapConfigRoot, resolveElectronProfile } from './storage/electron-profile'
import { acquireConfigInstanceGuard } from './config-instance-guard'
import { startOrAttachDesktopBackend, desktopBackendPaths } from './desktop-runtime-launcher'
import { connectDesktopRuntime, type DesktopRuntimeClient } from './desktop-runtime-client'
import { installDesktopRuntimeElectronAdapter } from './desktop-runtime-electron-adapter'
import { createDesktopNativeHandler } from './desktop-native-electron'
import { parseWebModeOptions } from './web-service/options'
import { createDesktopPreviewProxy } from './desktop-preview-proxy'
import type { DesktopShutdownWork } from './desktop-runtime-lifecycle'
import { PackageFileOpenRelay, packagePathsFromArgv } from './session-package/file-open'
import { SOMA_CASE_DEEP_LINK_READY_CHANNEL } from '../shared/soma-case-deep-link'
import { createSomaCaseDeepLinkDelivery } from './soma-cases/case-deep-link-delivery'
import {
  createSomaCaseDeepLinkMainBridge,
  registerSomaCaseProtocol,
  type SomaCaseDeepLinkMainBridge
} from './soma-cases/case-deep-link-electron'
import { MANAGED_PREVIEW_SCHEME } from './managed-preview-resources'
import {
  OFFICE_PREVIEW_RUNTIME_SCHEME_CONFIG,
  registerOfficePreviewRuntimeProtocol
} from './office-preview/office-preview-runtime-protocol'
import { createNativeI18n } from './locale/main-process-messages'
import { APP } from '../shared/app-config'
import {
  createDesktopHealthReporter,
  type DesktopHealthReporter
} from './diagnostics/desktop-health-reporter'
import {
  createLogger,
  diagnosticErrorFields,
  flushLogs,
  writeFatalLogSync
} from '@aipoch/diagnostics/node'
import {
  initializeApplicationDiagnostics,
  reportApplicationStartupFailure
} from './diagnostics/startup'
import { installChildProcessGoneLogging, startLocalCrashReporting } from './crash-diagnostics'
import {
  createRendererFailureReporter,
  registerRendererDiagnosticsIpc
} from './renderer-diagnostics'
import type { DiagnosticOperation } from '@aipoch/diagnostics/node'

const APP_NAME = 'Soma'
const APP_USER_MODEL_ID = 'top.restin.soma'
const bootstrapLog = createLogger('desktop-bootstrap')
const webServiceLog = createLogger('web-service')
let startupDiagnostics: DiagnosticOperation | undefined
let cleanupStartupClient: (() => Promise<void>) | undefined
let bootstrapPhase = 'credential-preflight'
let desktopHealthReporter: DesktopHealthReporter | undefined
const shortcutForZoomMenuRole = (role: string | undefined): InterfaceScaleShortcut | undefined => {
  switch (role?.toLowerCase()) {
    case 'zoomin':
      return 'increase'
    case 'zoomout':
      return 'decrease'
    case 'resetzoom':
      return 'reset'
    default:
      return undefined
  }
}

const menuItemToConstructorOptions = (item: MenuItem): MenuItemConstructorOptions => ({
  ...(item.role ? { role: item.role as MenuItemConstructorOptions['role'] } : { type: item.type }),
  ...(item.type !== 'separator' ? { label: item.label } : {}),
  ...(item.accelerator ? { accelerator: item.accelerator } : {}),
  enabled: item.enabled,
  visible: item.visible,
  ...(item.type === 'checkbox' || item.type === 'radio' ? { checked: item.checked } : {}),
  registerAccelerator: item.registerAccelerator,
  ...(item.submenu ? { submenu: item.submenu.items.map(menuItemToConstructorOptions) } : {}),
  ...(item.click && !item.role ? { click: item.click as MenuItemConstructorOptions['click'] } : {})
})

const buildZoomSafeApplicationMenu = (
  applicationMenu: Menu | null,
  MenuConstructor: typeof import('electron').Menu,
  isMainWindow: (window: BrowserWindow) => boolean,
  applyInterfaceScaleShortcut: (
    webContents: Pick<BrowserWindow['webContents'], 'getZoomFactor' | 'setZoomFactor' | 'send'>,
    shortcut: InterfaceScaleShortcut
  ) => void
): Menu | undefined => {
  if (!applicationMenu) return undefined

  const template: MenuItemConstructorOptions[] = applicationMenu.items.map((item) => {
    if (item.role?.toLowerCase() !== 'viewmenu' || !item.submenu)
      return menuItemToConstructorOptions(item)

    const submenu = MenuConstructor.buildFromTemplate(
      item.submenu.items.map((viewItem) => {
        const shortcut = shortcutForZoomMenuRole(viewItem.role)
        if (!shortcut) return menuItemToConstructorOptions(viewItem)

        return {
          label: viewItem.label,
          accelerator: viewItem.accelerator ?? undefined,
          click: (_menuItem: MenuItem, focusedWindow?: BaseWindow) => {
            if (!focusedWindow) return
            const browserWindow = focusedWindow as BrowserWindow

            if (isMainWindow(browserWindow)) {
              applyInterfaceScaleShortcut(browserWindow.webContents, shortcut)
              return
            }

            const webContents = browserWindow.webContents
            if (shortcut === 'reset') {
              webContents.setZoomLevel(0)
            } else {
              // Electron's zoomIn/zoomOut roles advance by 10%, which is half a Chromium
              // zoom level. Keep secondary windows aligned with their native menu behavior.
              const direction = shortcut === 'increase' ? 0.5 : -0.5
              webContents.setZoomLevel(webContents.getZoomLevel() + direction)
            }
          }
        }
      })
    )

    return {
      label: item.label,
      submenu
    }
  })

  return MenuConstructor.buildFromTemplate(template)
}

async function startDesktop(): Promise<void> {
  // Must run before app.whenReady(); see windows-occlusion.ts for the white-window failure it
  // prevents on Windows machines whose GPU driver trips Chromium's occlusion tracker.
  disableWindowsOcclusionTracking(process.platform, app.commandLine)
  const somaCaseLinks = createSomaCaseDeepLinkDelivery()
  // macOS delivers custom URLs through open-url, potentially before app.whenReady(). Register the
  // handler as soon as this module starts so the queue owns the link instead of the OS dropping it.
  app.on('open-url', (event, url) => {
    event.preventDefault()
    somaCaseLinks.enqueueFromArgv([url])
  })
  const { headless } = parseWebModeOptions(process.argv)
  configureRuntimeMetadata(() => ({
    version: app.getVersion(),
    locale: app.getLocale(),
    packaged: app.isPackaged,
    applicationPath: app.getAppPath(),
    homePath: app.getPath('home'),
    downloadsPath: app.getPath('downloads'),
    resourcesPath: process.resourcesPath
  }))
  configureIpcHandlerRegistry(ipcMain)
  protocol.registerSchemesAsPrivileged([
    MANAGED_PREVIEW_SCHEME,
    OFFICE_PREVIEW_RUNTIME_SCHEME_CONFIG
  ])
  const initialBackendPaths = desktopBackendPaths({
    applicationPath: app.getAppPath(),
    resourcesPath: process.resourcesPath,
    packaged: app.isPackaged
  })
  const crashReporterInstance = randomUUID()
  const allowedInstallationProcessIds = (): number[] => [
    process.pid,
    ...app.getAppMetrics().map((metric) => metric.pid),
    ...inspectOwnedLinuxAppImageLauncher(),
    ...inspectOwnedLinuxZygoteProcesses(),
    ...inspectOwnedCrashpadProcesses({
      installationRoot:
        process.platform === 'linux'
          ? dirname(process.execPath)
          : installationRootForEntry(initialBackendPaths.entry),
      crashDumpsPath: app.getPath('crashDumps'),
      instanceId: crashReporterInstance
    })
  ]
  let initialRecoveryError: DesktopRuntimeStartupError | undefined
  let startupCredentialCiphertexts: Buffer[] | undefined
  let startupCredentialInventoryCapturedAt: number | undefined
  let installationStartup: Awaited<ReturnType<typeof resolveDesktopInstallationStartup>>
  try {
    installationStartup = await resolveDesktopInstallationStartup({
      installationRoot: installationRootForEntry(initialBackendPaths.entry),
      allowedProcessIds: allowedInstallationProcessIds,
      version: app.getVersion()
    })
  } catch (error) {
    if (!(error instanceof DesktopRuntimeStartupError)) throw error
    initialRecoveryError = error
  }
  const completeVerifiedStartup = installationStartup?.completeAfterReady
  const verifiedStartupOutcome = installationStartup?.outcome
  let preservedStartupOptions = installationStartup?.startupOptions
  let windowsUpdateAlreadyConfirmed = false
  if (process.platform === 'win32') {
    // A supplied update identity selects data and credentials: missing/corrupt configuration must
    // fail startup, never silently fall back to a different profile.
    const windowsUpdateStartup = await resolveWindowsUpdateStartup({
      appData: app.getPath('appData'),
      args: process.argv,
      version: app.getVersion(),
      applicationPath: process.execPath
    })
    preservedStartupOptions ??= windowsUpdateStartup?.startupOptions
    windowsUpdateAlreadyConfirmed = windowsUpdateStartup?.confirmed ?? false
  }
  const credentialArgs = preservedStartupOptions
    ? [
        `--credential-store=${preservedStartupOptions.credentialStore}`,
        ...(preservedStartupOptions.passwordStore
          ? [`--password-store=${preservedStartupOptions.passwordStore}`]
          : [])
      ]
    : process.argv.filter(
        (arg) => arg.startsWith('--credential-store=') || arg.startsWith('--password-store=')
      )
  if (preservedStartupOptions?.passwordStore)
    app.commandLine.appendSwitch('password-store', preservedStartupOptions.passwordStore)
  configureCredentialStore(credentialArgs, process.platform, false)
  const configRoot =
    preservedStartupOptions?.configRoot ??
    resolveBootstrapConfigRoot(app.getPath('home'), app.isPackaged)
  const allowMultipleInstances =
    !app.isPackaged && process.env.OPEN_SCIENCE_ALLOW_MULTI_INSTANCE === '1'
  const configInstanceGuard =
    app.isPackaged && !allowMultipleInstances
      ? await acquireConfigInstanceGuard({ configRoot })
      : undefined
  const configInstanceGuardHandle =
    configInstanceGuard?.status === 'acquired' ? configInstanceGuard : undefined
  const configRootOwnedByAnotherInstance = configInstanceGuard?.status === 'occupied'
  const profilePath = resolveElectronProfile({
    appData: app.getPath('appData'),
    configRoot,
    packaged: app.isPackaged,
    ...(preservedStartupOptions
      ? { env: { ...process.env, OPEN_SCIENCE_USER_DATA: preservedStartupOptions.profilePath } }
      : {})
  })
  // Selecting paths does not open Chromium databases; scope the lock before credential preflight.
  app.setPath('userData', profilePath)
  app.setPath('sessionData', profilePath)
  // Always run Electron's profile-scoped lock, including after a config-root conflict. For the same
  // Chromium profile Electron treats this as an ordinary secondary launch and forwards argv to the
  // primary's second-instance handler. A different profile can acquire the lock, but this process
  // must still exit without starting so the config-root guard's single-owner guarantee holds.
  if (!allowMultipleInstances && !app.requestSingleInstanceLock()) {
    await configInstanceGuardHandle?.close()
    app.quit()
    return
  }
  if (configRootOwnedByAnotherInstance) {
    bootstrapLog.warn('another Soma process already owns this data root', { configRoot })
    app.releaseSingleInstanceLock()
    app.quit()
    return
  }
  if (app.isPackaged) {
    try {
      desktopHealthReporter = createDesktopHealthReporter({
        configRoot,
        appVersion: app.getVersion(),
        platform: process.platform,
        arch: process.arch,
        endpoint: APP.health.eventUrl
      })
    } catch (error) {
      bootstrapLog.warn('desktop health reporter unavailable', diagnosticErrorFields(error))
    }
  }
  // A packaged profile holds the local database, web token and provider credentials. Narrow its
  // Windows DACL before anything reads those secrets; a failure is reported but must not block start.
  hardenProfileAcl(configRoot, {
    log: (message, error) =>
      bootstrapLog.warn(message, {
        error: error instanceof Error ? error.message : String(error)
      })
  })
  const startupCaseLinks = somaCaseLinks.enqueueFromArgv(process.argv)
  if (startupCaseLinks.rejected > 0)
    bootstrapLog.warn('Rejected malformed Soma case deep links from startup arguments', {
      rejected: startupCaseLinks.rejected
    })
  // Verified handoff configuration selects the credential identity before Chromium starts.
  // An incomplete installation opens only the recovery shell and never reads application secrets.
  if (!initialRecoveryError) {
    const bootstrapLease = acquireCredentialBootstrapLease({
      home: app.getPath('home'),
      profilePath,
      platform: process.platform
    })
    try {
      const identity = selectStartupCredentialIdentity({
        platform: process.platform,
        packaged: app.isPackaged,
        credentialStore: getCredentialStore(),
        linuxPasswordStore: app.commandLine.getSwitchValue('password-store')
      })
      app.setName(identity.appName)
      startupCredentialCiphertexts =
        identity.backend === 'file'
          ? undefined
          : readCredentialCiphertexts({ configRoot, profilePath })
      startupCredentialInventoryCapturedAt = Date.now()
      prepareCredentialValidation(
        identity,
        { configRoot, profilePath },
        startupCredentialCiphertexts
      )
      if (identity.backend === 'windows-dpapi') initializeNodeWindowsProfileKey(profilePath)
    } finally {
      bootstrapLease.release()
    }
  }
  const BLOCKED_QUIT_DEADLINE_MS = 8_000
  let startupQuitRequested = false
  let startupBlocked = false
  // The backend this Desktop spawned (detached) while startup is not yet attached. A quit from the
  // startup shell must stop it, otherwise it keeps the runtime lock after the app is gone.
  let startedBackend: ChildProcess | undefined
  let blockedExit: Promise<void> | undefined
  const exitFromStartup = (): Promise<void> =>
    (blockedExit ??= (async () => {
      try {
        const child = startedBackend
        if (client) {
          await Promise.race([
            client.quit().then((lease) => retainShutdownLease(lease)),
            new Promise((resolve) => setTimeout(resolve, BLOCKED_QUIT_DEADLINE_MS).unref())
          ])
        } else if (child && child.exitCode === null && child.signalCode === null) {
          await new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, BLOCKED_QUIT_DEADLINE_MS)
            timer.unref()
            child.once('exit', () => resolve())
            child.kill('SIGTERM')
          })
        }
      } catch {
        // Quit must always complete; a failed stop is reported by the next launch's recovery.
      } finally {
        // A blocked gate is recoverable, so it is not a failure while it is still on screen. The
        // launch becomes a failure only when the process leaves without ever reaching ready.
        if (runtimeStartupState.phase !== 'ready') {
          desktopHealthReporter?.reportStartup('failed', 'startup_exited_before_ready')
          await Promise.race([
            desktopHealthReporter?.flush() ?? Promise.resolve(),
            new Promise((resolve) => setTimeout(resolve, 1_500).unref())
          ]).catch(() => undefined)
        }
        app.exit(0)
      }
    })())
  const holdStartupQuit = (event: Electron.Event): void => {
    event.preventDefault()
    startupQuitRequested = true
    if (startupBlocked) void exitFromStartup()
  }
  app.on('before-quit', holdStartupQuit)
  const packageFiles = new PackageFileOpenRelay(() => {
    void client?.invokeHost('desktop:open-package', [null]).catch(reportError)
  })
  app.on('open-file', (event, path) => {
    event.preventDefault()
    packageFiles.receive(path)
  })
  let showMainWindow: (() => BrowserWindow) | undefined = undefined
  let secondInstancePending = false
  app.on('second-instance', (_event, argv, cwd) => {
    for (const path of packagePathsFromArgv(argv, cwd)) packageFiles.receive(path)
    somaCaseLinks.enqueueFromArgv(argv)
    if (showMainWindow) showMainWindow()
    else secondInstancePending = true
  })
  for (const path of packagePathsFromArgv(process.argv, process.cwd())) packageFiles.receive(path)
  let client: DesktopRuntimeClient | undefined = undefined
  const reportError = (error: unknown): void => {
    bootstrapLog.error('desktop operation failed', {
      error: projectDiagnosticError(error, { configRoot, home: app.getPath('home') })
    })
    dialog.showErrorBox(APP_NAME, error instanceof Error ? error.message : String(error))
  }
  bootstrapPhase = 'electron-ready'
  await app.whenReady()
  try {
    const registered = registerSomaCaseProtocol(app, {
      packaged: app.isPackaged,
      defaultApp: (process as NodeJS.Process & { defaultApp?: boolean }).defaultApp === true,
      execPath: process.execPath,
      argv: process.argv,
      resolvePath: resolve
    })
    if (!registered)
      bootstrapLog.warn('Soma case protocol registration was not accepted', {
        platform: process.platform,
        packaged: app.isPackaged
      })
  } catch (error) {
    bootstrapLog.warn('Soma case protocol registration failed', {
      error: error instanceof Error ? error.message : String(error)
    })
  }
  if (process.platform === 'win32')
    prefetchSystemBootIdentity().catch((error: unknown) =>
      bootstrapLog.warn('boot identity prefetch failed', { error: String(error) })
    )
  app.setName(app.isPackaged ? APP_NAME : `${APP_NAME} (DEV)`)
  app.setAppLogsPath(join(profilePath, 'desktop-logs'))
  const diagnostics = initializeApplicationDiagnostics({
    logDir: app.getPath('logs'),
    version: app.getVersion(),
    isPackaged: app.isPackaged,
    platform: process.platform,
    arch: process.arch,
    electronVersion: process.versions.electron,
    nodeVersion: process.versions.node,
    cpuUsage: process.cpuUsage
  })
  startupDiagnostics = diagnostics.operation
  bootstrapLog.info('desktop profile initialized', {
    actualPaths: {
      userData: app.getPath('userData'),
      sessionData: app.getPath('sessionData')
    },
    requestedPaths: {
      configRoot,
      environmentUserData: process.env.OPEN_SCIENCE_USER_DATA ?? null,
      commandLineUserData: app.commandLine.getSwitchValue('user-data-dir')
    }
  })
  installChildProcessGoneLogging(
    (listener) => app.on('child-process-gone', listener),
    diagnostics.log
  )
  process.on('uncaughtExceptionMonitor', (error, origin) =>
    writeFatalLogSync('main', origin, diagnosticErrorFields(error))
  )
  registerRendererDiagnosticsIpc(
    ipcMain,
    createRendererFailureReporter({ log: createLogger('renderer') })
  )
  startLocalCrashReporting({
    platform: process.platform,
    productName: APP_NAME,
    companyName: 'aipoch',
    appVersion: app.getVersion(),
    start: (options) =>
      crashReporter.start({
        ...options,
        globalExtra: { openScienceInstance: crashReporterInstance }
      })
  })
  const [
    { electronApp },
    { default: icon },
    { default: iconDark },
    { default: iconWindows },
    { default: iconDarkWindows },
    { default: trayMacTemplate },
    { default: trayLightWindows },
    { default: trayDarkWindows },
    { default: trayLinux }
  ] = await Promise.all([
    import('@electron-toolkit/utils'),
    import('../../resources/icon.png?asset'),
    import('../../resources/icon-dark.png?asset'),
    import('../../resources/icon-light.ico?asset'),
    import('../../resources/icon-dark.ico?asset'),
    import('../../resources/trayTemplate.png?asset'),
    import('../../resources/tray-light.ico?asset'),
    import('../../resources/tray-dark.ico?asset'),
    import('../../resources/tray.png?asset')
  ])

  // Windows gets multi-resolution ICOs for title-bar and Alt-Tab fidelity; the macOS runtime Dock
  // Theme override and Linux use matching lossless 1024px PNGs. The installed macOS icon itself is
  // build/icon.icon (electron-builder.yml), not either runtime PNG.
  const iconVariantPaths =
    process.platform === 'win32'
      ? { light: iconWindows, dark: iconDarkWindows }
      : { light: icon, dark: iconDark }
  // The static fallback on Windows stays the dark tile: it is byte-identical to the legacy tray.ico,
  // so a missing/unreadable variant asset degrades to the pre-change appearance.
  const trayIconPath =
    process.platform === 'win32' ? trayDarkWindows : process.platform === 'linux' ? trayLinux : icon
  // Windows keeps one tray tile per app-icon variant so the tray glyph can follow the variant the
  // user picks in settings (setTrayIconVariant); other platforms use a single static tray icon.
  const trayVariantIconPaths =
    process.platform === 'win32' ? { light: trayLightWindows, dark: trayDarkWindows } : undefined

  startupDiagnostics?.phase('load-native-shell')
  const { createMainWindow, configureMainWindow, isMainWindow } = await import('./windows')
  const { applyInterfaceScaleShortcut, installWindowShortcuts } = await import('./window-shortcuts')
  const { registerWindowZoomIpcHandler, registerWindowCloseIpcHandler } =
    await import('./window-ipc')
  const { registerWindowsTitleBarIpc } = await import('./windows-titlebar')
  const { registerWindowFindIpcHandlers } = await import('./window-find-ipc')
  const { createAppIconController, buildAppIconPreviews } = await import('./app-icon')
  const { createAppTray, refreshAppTrayLocale, refreshAppTrayNavigation, setTrayIconVariant } =
    await import('./tray')
  const { createDesktopNotificationHandler } = await import('./notifications/electron-wiring')
  const { createDesktopAttentionController } = await import('./notifications/desktop-attention')
  const { createDesktopBadgeAdapter, createWindowsBadgeBitmap } =
    await import('./notifications/desktop-badge')
  const { registerUnreadTaskIpc } = await import('./notifications/unread-task-ipc')
  const { createElectronCloseConfirm } = await import('./window-close-confirm')
  const { installAppLifecycle } = await import('./app-lifecycle')
  const {
    createElectronSessionPersistenceFlush,
    notifyRendererSessionPersistenceFlushAborted,
    rendererSessionPersistenceFlushBlocksShutdown
  } = await import('./session-persistence/renderer-flush')
  const { installSystemLifecycleAdapters } = await import('./system-lifecycle-adapters')
  if (process.platform === 'darwin')
    Menu.setApplicationMenu(
      Menu.buildFromTemplate([
        { role: 'appMenu' },
        { role: 'fileMenu' },
        { role: 'editMenu' },
        { role: 'viewMenu' },
        { role: 'windowMenu' },
        { role: 'help', submenu: [] }
      ])
    )
  const menu = buildZoomSafeApplicationMenu(
    Menu.getApplicationMenu(),
    Menu,
    isMainWindow,
    applyInterfaceScaleShortcut
  )
  if (menu) Menu.setApplicationMenu(menu)
  // Windows and Linux render the menu inside the app window. Soma's own UI already exposes
  // every action it needs, so remove the native File/Edit/View/Help bar instead of leaving
  // a second, platform-specific navigation surface.
  if (process.platform !== 'darwin') Menu.setApplicationMenu(null)
  electronApp.setAppUserModelId(APP_USER_MODEL_ID)
  installWindowShortcuts(app, undefined, isMainWindow)
  registerWindowZoomIpcHandler()
  registerWindowsTitleBarIpc({ isMainWindow })
  registerWindowCloseIpcHandler()
  registerWindowFindIpcHandlers()
  startupDiagnostics?.phase('native-shell-configured')
  let requestSystemShutdown = (): void => app.quit()
  const system = installSystemLifecycleAdapters({
    windowSessionEndEvents: process.platform === 'win32',
    powerShutdownEvent: process.platform !== 'win32',
    headless: true,
    signalSource: process,
    powerMonitor,
    getWindows: () => BrowserWindow.getAllWindows(),
    requestSystemShutdown: () => requestSystemShutdown()
  })
  system.installPowerMonitorListeners()
  const isApplicationWindow = (sender: WebContents): boolean => {
    const window = BrowserWindow.fromWebContents(sender)
    return Boolean(window && isMainWindow(window))
  }
  const { registerComposerDraftIpc } = await import('./composer-drafts')
  registerComposerDraftIpc({
    ipcMain,
    profilePath,
    isTrustedSender: isApplicationWindow,
    logWarn: (message, data) => bootstrapLog.warn(message, data)
  })
  let somaCaseDeepLinkBridge: SomaCaseDeepLinkMainBridge | undefined = undefined
  let somaCaseDeepLinkRendererReady = false
  const flushSomaCaseDeepLinks = (): void => {
    if (somaCaseDeepLinkBridge && somaCaseDeepLinkRendererReady)
      somaCaseDeepLinkBridge.rendererReady()
  }
  const markSomaCaseDeepLinkRendererUnavailable = (): void => {
    somaCaseDeepLinkRendererReady = false
    somaCaseLinks.markUnready()
  }
  ipcMain.on(SOMA_CASE_DEEP_LINK_READY_CHANNEL, (event) => {
    // Only the trusted main frame may declare the deep-link listener ready. A child frame or a
    // secondary window must not drain the application's pending distribution links.
    if (
      !isApplicationWindow(event.sender) ||
      !event.senderFrame ||
      event.senderFrame !== event.sender.mainFrame
    )
      return
    somaCaseDeepLinkRendererReady = true
    flushSomaCaseDeepLinks()
  })
  let getMainWindow = (): BrowserWindow | undefined => undefined
  let isMainWindowHidden = (): boolean => false
  let relay: ReturnType<typeof installDesktopRuntimeElectronAdapter> | undefined
  let plannedRelaunch = false
  let relaunchConfirmation: Promise<void> | undefined
  let updateCommitted = false
  let runtimeStopped = false
  const autoReconnectRef: {
    current: ReturnType<typeof createDesktopRuntimeAutoReconnect> | undefined
  } = { current: undefined }
  let shutdownLease: RuntimeDirectoryLease | undefined
  const retainShutdownLease = (lease: RuntimeDirectoryLease | undefined): void => {
    if (lease) shutdownLease = lease
  }
  app.once('will-quit', () => {
    autoReconnectRef.current?.stop()
    shutdownLease?.release()
  })
  let preview: Awaited<ReturnType<typeof createDesktopPreviewProxy>> | undefined
  let tray: ReturnType<typeof createAppTray>
  let icons: ReturnType<typeof createAppIconController> | undefined = undefined
  const i18n = createNativeI18n('en')
  const translate = i18n.t.bind(i18n)
  const staleWindows = new Set<number>()
  const markStale = (sender: WebContents): void => {
    if (sender.isDestroyed()) return
    staleWindows.add(sender.id)
    try {
      sender.send(DESKTOP_RUNTIME_RECOVERY_CHANNELS.stateChanged, {
        ...recovery?.state(),
        phase: 'disconnected',
        epoch: (recovery?.state().epoch ?? 0) + 1,
        closing: false
      })
    } catch {
      /* A destroyed document has no recovery surface. */
    }
  }
  const broadcast = (channel: string, payload: unknown): void => {
    deliverDesktopEvent(
      BrowserWindow.getAllWindows(),
      isMainWindow,
      channel,
      payload,
      channel === DESKTOP_RUNTIME_RECOVERY_CHANNELS.stateChanged
        ? undefined
        : (window) => markStale(window.webContents)
    )
  }
  // Electron and the native shell are ready enough to paint the product's own startup surface. Keep
  // database and service startup behind this single window instead of leaving a blank desktop for the
  // length of the Node backend launch. Preview protocols are installed first so no window outruns the
  // handler that owns managed preview URLs.
  startupDiagnostics?.phase('preview-protocols')
  for (const target of [session.defaultSession, session.fromPartition('reviewer-paged-preview')]) {
    target.protocol.handle(MANAGED_PREVIEW_SCHEME.scheme, (request) =>
      preview
        ? preview.fetch(request)
        : Promise.resolve(new Response('Runtime unavailable', { status: 503 }))
    )
    registerOfficePreviewRuntimeProtocol(
      {
        runtimeHtmlPath: join(__dirname, '../renderer/office-preview.html'),
        devServerUrl: process.env.ELECTRON_RENDERER_URL,
        fetchRuntime: (url) => net.fetch(url, { bypassCustomProtocolHandlers: true })
      },
      target.protocol
    )
  }
  let state: DatabaseStartupState = { phase: 'checking' }
  let runtimeStartupState: RuntimeStartupState = { phase: 'idle' }
  const requireStartupFrame = (event: Electron.IpcMainInvokeEvent): void => {
    if (
      !isApplicationWindow(event.sender) ||
      !event.senderFrame ||
      event.senderFrame !== event.sender.mainFrame
    )
      throw new Error('Startup recovery requires the main application frame.')
  }
  // Both startup gates read their state as the window mounts. Register these before the window exists
  // so the first paint shows the real startup stage instead of a failed IPC read.
  ipcMainHandle(RUNTIME_STARTUP_CHANNELS.getState, (event) => {
    requireStartupFrame(event)
    return runtimeStartupState
  })
  ipcMainHandle(DATABASE_STARTUP_CHANNELS.getState, () => state)
  let earlyMainWindow: BrowserWindow | undefined
  let earlyMainWindowClosed = false
  let lifecycleInstalled = false
  if (!headless) {
    earlyMainWindow = createMainWindow(undefined, translate)
    const window = earlyMainWindow
    window.once('closed', () => {
      earlyMainWindowClosed = true
      // Before the lifecycle exists there is no tray and no window-all-closed owner; a closed shell
      // must end the launch instead of stranding an invisible process.
      if (!lifecycleInstalled) void exitFromStartup()
    })
    showMainWindow = () => {
      window.show()
      return window
    }
  }
  startupDiagnostics?.phase('notification-projection')
  const visibility = registerUnreadTaskIpc({
    getMainWindow: () => getMainWindow(),
    controller: {
      syncViewState: async (state) => client?.notificationView('view', state.visibleSessionId)
    },
    onError: reportError
  })
  const badge = createDesktopBadgeAdapter({
    platform: process.platform,
    setBadgeCount: (count) => app.setBadgeCount(count),
    isUnityRunning: () => app.isUnityRunning(),
    getMainWindow: () => getMainWindow(),
    createWindowsOverlay: (label) =>
      nativeImage.createFromBitmap(createWindowsBadgeBitmap(label), {
        width: 16,
        height: 16,
        scaleFactor: 1
      }),
    onError: reportError
  })
  const attention = createDesktopAttentionController({
    platform: process.platform,
    headless,
    isAppFocused: () => BrowserWindow.getAllWindows().some((window) => window.isFocused()),
    isMainWindowHidden: () => isMainWindowHidden(),
    getMainWindow: () => getMainWindow(),
    ...(process.platform === 'darwin' ? { dock: app.dock } : {}),
    onError: reportError
  })
  const makeNotifications = (): ReturnType<typeof createDesktopNotificationHandler> =>
    createDesktopNotificationHandler({
      delivery: {
        notificationCtor: Notification,
        liveNotifications: new Set(),
        log: diagnostics.log,
        headless,
        translate
      },
      isAppFocused: () => BrowserWindow.getAllWindows().some((window) => window.isFocused()),
      isMainWindowFocused: () => getMainWindow()?.isFocused() ?? false,
      confirmSessionVisible: visibility.confirmSessionVisible,
      setBadgeCount: (count) => badge.setCount(count),
      requestAttention: () => attention.request(),
      clearAttention: () => attention.clear(),
      activate: () => {
        showMainWindow?.().webContents.send('notifications:open-session')
      },
      onAction: (token, action) => client?.notificationAction(token, action)
    })
  let notifications = makeNotifications()
  let reconcileWait:
    | {
        epoch: number
        pending: Map<number, WebContents['mainFrame']>
        resolve(): void
        reject(error: Error): void
      }
    | undefined
  const recoveryEvents = createDesktopRecoveryEventBuffer()
  const native = createDesktopNativeHandler((id) => relay?.documentFor(id), isApplicationWindow)
  let ready = false
  let acceptStartupEvents = false
  let readiness: Promise<void> = Promise.resolve()
  const nativeChannels = new Set([
    'settings:list-app-icons',
    'cli:get-status',
    'cli:install',
    'cli:uninstall',
    'update:get-app-info',
    'update:get-status',
    'update:check',
    'update:download',
    'update:cancel',
    'update:apply',
    'update:recheck',
    'update:recover'
  ])
  const recoveryReadChannels = new Set([
    'sessions:list',
    'sessions:load-all',
    'sessions:load-one',
    'sessions:list-runtime-terminal-failures',
    'projects:list',
    'projects:list-deletion-cleanup',
    'settings:get-settings',
    'settings:is-encryption-available',
    'settings:get-preflight',
    'settings:is-npm-available',
    'lifecycle:client-id',
    'acp:get-state',
    'compute:jobs:list',
    'compute:list',
    'notebook:state'
  ])
  const installRelay = (): void => {
    relay?.uninstall()
    const attached = client!
    relay = installDesktopRuntimeElectronAdapter(
      {
        commandNames: () => attached.commandNames().filter((name) => !nativeChannels.has(name)),
        invoke: (...args) => {
          if (
            ((recovery && recovery.state().phase !== 'connected') ||
              staleWindows.has(relay?.documentFor(args[0])?.id ?? -1)) &&
            !recoveryReadChannels.has(args[1])
          )
            return Promise.reject(
              new Error('Desktop is recovering. This operation was not submitted.')
            )
          return attached.invoke(...args)
        },
        release: (id) => attached.release(id)
      },
      isApplicationWindow
    )
  }
  const publishStartup = (next: DatabaseStartupState): void => {
    readiness = readiness
      .then(async () => {
        if (next.phase === 'ready' && !ready) {
          try {
            preview = await createDesktopPreviewProxy(configRoot, client!.processId())
          } catch (error) {
            // Preview rendering is degradable. A temporary proxy/port failure must not strand the
            // renderer on the database gate when the authoritative backend is already ready.
            reportError(error)
          }
          installRelay()
          ready = true
          if (preview) {
            // The web service lives in the Node backend (#3358) and logs to its own file; packaged
            // certification parses the app stdout for this readiness line, so main re-publishes it.
            webServiceLog.info(`Soma Web: http://127.0.0.1:${preview.port}/`, {
              host: '127.0.0.1',
              port: preview.port,
              source: 'node-backend'
            })
          }
          // Database and runtime readiness already became authoritative in Node. Publish that
          // transition before slower native presentation work so a stuck icon or settings refresh
          // cannot strand the renderer on the database-checking screen.
          state = next
          broadcast(DATABASE_STARTUP_CHANNELS.stateChanged, state)
          const settings = (await client!.invokeHost('settings:get-settings')) as SettingsSnapshot
          icons?.setVariant(settings.appIconVariant)
          packageFiles.bind((path) => {
            showMainWindow?.()
            void client!.invokeHost('desktop:open-package', [path]).catch(reportError)
          })
          return
        }
        state = next
        broadcast(DATABASE_STARTUP_CHANNELS.stateChanged, state)
      })
      .catch(reportError)
  }
  let startupWindow: BrowserWindow | undefined
  let startupFailure: DesktopRuntimeStartupError | undefined
  let continueStartup: (() => void) | undefined
  let startupAction: Promise<RuntimeStartupState> | undefined
  const publishRuntimeStartup = (next: RuntimeStartupState): void => {
    runtimeStartupState = next
    broadcast(RUNTIME_STARTUP_CHANNELS.onStateChanged, next)
    if (next.phase === 'ready') desktopHealthReporter?.reportStartup('ready')
    if (next.phase === 'ready' && process.platform === 'win32' && !windowsUpdateAlreadyConfirmed) {
      // Also acknowledge a successful user-initiated startup repair after an initial failure.
      void acknowledgeWindowsUpdateReady({
        appData: app.getPath('appData'),
        args: process.argv,
        version: app.getVersion(),
        applicationPath: process.execPath,
        profilePath,
        waitForPresentation: () => waitForWindowsUpdateWindow(getMainWindow() ?? undefined),
        verifyReady: (expected) => verifyDesktopRecoveryReadiness(client!, expected)
      }).catch((error) =>
        bootstrapLog.warn(
          'Update readiness could not be acknowledged',
          diagnosticErrorFields(error)
        )
      )
    }
  }
  const waitForStartupRetry = async (failure: DesktopRuntimeStartupError): Promise<void> => {
    startupBlocked = true
    startupFailure = failure
    publishRuntimeStartup({ phase: 'blocked', issue: failure.issue })
    if (!startupWindow) {
      const reusingEarlyWindow = earlyMainWindow !== undefined && !earlyMainWindowClosed
      const window = reusingEarlyWindow ? earlyMainWindow! : createMainWindow(undefined, translate)
      startupWindow = window
      if (!reusingEarlyWindow)
        window.once('closed', () => {
          if (startupWindow === window) void exitFromStartup()
        })
    }
    showMainWindow = () => {
      startupWindow!.show()
      return startupWindow!
    }
    await new Promise<void>((resolve) => {
      continueStartup = resolve
    })
    continueStartup = undefined
  }
  const validatePreservedConfiguration = (config: RuntimeStartupOptions): void => {
    if (
      config.configRoot !== configRoot ||
      config.profilePath !== profilePath ||
      config.credentialStore !== getCredentialStore() ||
      (config.passwordStore ?? '') !== app.commandLine.getSwitchValue('password-store')
    )
      throw new Error(
        'The running service uses a different credential profile. Reopen Desktop with the original configuration before stopping it.'
      )
  }
  const performStartupAction = (recover: boolean): Promise<RuntimeStartupState> => {
    if (startupAction) return startupAction
    const failure = startupFailure
    if (!failure) return Promise.resolve(runtimeStartupState)
    startupAction = (async () => {
      publishRuntimeStartup({ phase: recover ? 'recovering' : 'stopping', issue: failure.issue })
      try {
        if (recover) await failure.recover()
        else {
          if (failure.startupOptions) validatePreservedConfiguration(failure.startupOptions)
          await failure.stopAndContinue()
          preservedStartupOptions = failure.startupOptions
        }
        if (initialRecoveryError) {
          app.relaunch()
          app.exit(0)
        } else continueStartup?.()
      } catch (error) {
        startupFailure =
          error instanceof DesktopRuntimeStartupError
            ? error
            : new DesktopRuntimeStartupError(
                {
                  ...failure.issue,
                  reason:
                    failure.issue.reason === 'legacy-service'
                      ? 'legacy-service'
                      : 'startup-recovery-required',
                  canStop: failure.issue.reason === 'legacy-service' && failure.issue.canStop,
                  canRecover:
                    (recover || failure.issue.reason === 'legacy-service') &&
                    failure.issue.canRecover,
                  diagnostics: JSON.stringify(
                    projectDiagnosticError(error, { configRoot, home: app.getPath('home') })
                  )
                },
                'Startup recovery was not confirmed.',
                failure.issue.reason === 'legacy-service'
                  ? () => failure.stopAndContinue()
                  : undefined,
                recover || failure.issue.reason === 'legacy-service'
                  ? () => failure.recover()
                  : undefined
              )
        publishRuntimeStartup({ phase: 'blocked', issue: startupFailure.issue })
      }
      return runtimeStartupState
    })().finally(() => {
      startupAction = undefined
    })
    return startupAction
  }
  ipcMainHandle(RUNTIME_STARTUP_CHANNELS.stopAndContinue, (event) => {
    requireStartupFrame(event)
    return performStartupAction(false)
  })
  ipcMainHandle(RUNTIME_STARTUP_CHANNELS.recover, (event) => {
    requireStartupFrame(event)
    return performStartupAction(true)
  })
  ipcMainHandle(RUNTIME_STARTUP_CHANNELS.quit, (event) => {
    requireStartupFrame(event)
    app.exit(0)
  })
  startupDiagnostics?.phase('main-window')
  startupDiagnostics?.phase('launch-node-runtime')
  let launch!: Awaited<ReturnType<typeof startOrAttachDesktopBackend>>
  // Shared by the first launch and the startup replacement of a stopping Runtime, so a replacement
  // keeps the preserved service port and credential arguments of the original launch.
  const launchInitialBackend = async (): Promise<void> => {
    launch = await startOrAttachDesktopBackend({
      onStatus: (status) => {
        bootstrapLog.info('backend startup status', status)
      },
      configRoot,
      profilePath,
      version: app.getVersion(),
      ...initialBackendPaths,
      packaged: app.isPackaged,
      credentialInventory: startupCredentialCiphertexts,
      credentialInventoryCapturedAt: startupCredentialInventoryCapturedAt,
      args: [
        ...credentialArgs,
        ...(preservedStartupOptions ? [`--serve=${preservedStartupOptions.port}`] : [])
      ]
    })
    startedBackend = launch.startedProcess
  }
  while (true) {
    try {
      if (initialRecoveryError) throw initialRecoveryError
      await installationStartup?.completeBeforeLaunch()
      installationStartup = undefined
      await launchInitialBackend()
      startupBlocked = false
      break
    } catch (error) {
      if (!(error instanceof DesktopRuntimeStartupError)) throw error
      startupFailure = error
      if (error.startupOptions) {
        try {
          validatePreservedConfiguration(error.startupOptions)
        } catch (configurationError) {
          startupFailure = new DesktopRuntimeStartupError(
            { ...error.issue, canStop: false, diagnostics: String(configurationError) },
            error.message
          )
        }
      }
      await waitForStartupRetry(startupFailure)
    }
  }
  startupDiagnostics?.phase('connect-node-runtime')
  const deliverRuntimeEvent = ({
    channel,
    payload
  }: {
    channel: string
    payload: unknown
  }): void => {
    if (channel === 'locale:changed') {
      void i18n
        .changeLanguage((payload as LocalePreferenceSnapshot).locale)
        .then(() => refreshAppTrayLocale(tray))
    }
    if (channel === 'settings:changed') {
      const variant = (payload as SettingsSnapshot).appIconVariant
      icons?.setVariant(variant)
      if (tray && trayVariantIconPaths) setTrayIconVariant(tray, trayVariantIconPaths, variant)
    }
    broadcast(channel, payload)
    if (/^(session:|project:|acp:state|side-chat:event|notebook:changed)/.test(channel))
      refreshAppTrayNavigation(tray)
  }
  const attach = async (signal?: AbortSignal): Promise<DesktopRuntimeClient> => {
    const attached = await connectDesktopRuntime({
      ...launch,
      signal,
      onStartupState: (next) => {
        if (acceptStartupEvents && attached === client) publishStartup(next)
      },
      onNativeResponseSent: (request, result) => {
        if (request.request.operation === 'app-quit' && result === true && attached === client) {
          setImmediate(() => {
            if (attached === client) app.quit()
          })
          return
        }
        if (
          request.request.operation !== 'runtime-relaunch' ||
          result !== true ||
          attached !== client ||
          !plannedRelaunch
        )
          return
        relaunchConfirmation = attached
          .waitForStopped()
          .then((lease) => {
            retainShutdownLease(lease)
            app.relaunch()
            app.exit(0)
          })
          .catch((error) => {
            plannedRelaunch = false
            recovery?.setClosing(false)
            attached.close()
            recovery?.disconnect(attached)
            reportError(error)
          })
          .finally(() => {
            relaunchConfirmation = undefined
          })
      },
      onNativeRequest: async (request, signal) => {
        signal.throwIfAborted()
        if (request.request.operation === 'app-quit') {
          if (attached !== client || !attached.ownsRuntime()) return false
          return true
        }
        if (request.request.operation === 'runtime-relaunch') {
          if (attached !== client || !attached.ownsRuntime() || plannedRelaunch) return false
          plannedRelaunch = true
          recovery?.setClosing(true)
          return true
        }
        if (request.request.operation === 'renderer-flush') {
          const outcome = await createElectronSessionPersistenceFlush(() => getMainWindow())()
          const blocked = rendererSessionPersistenceFlushBlocksShutdown(
            outcome,
            request.request.policy
          )
          if (blocked) notifyRendererSessionPersistenceFlushAborted(() => getMainWindow())
          return !blocked
        }
        if (request.request.operation === 'renderer-flush-aborted') {
          notifyRendererSessionPersistenceFlushAborted(() => getMainWindow())
          return null
        }
        return request.request.operation.startsWith('notification-')
          ? notifications.handle(request, signal)
          : native(request, signal)
      },
      onDocumentEvent: (event) => {
        if (attached === client)
          relay?.documentFor(event.clientId)?.send(event.channel, event.payload)
      },
      onUploadProgress: (id, progress) => {
        if (attached === client) relay?.documentFor(id)?.send('uploads:transfer-progress', progress)
      },
      onEvent: ({ channel, payload }) => {
        if (attached !== client) return
        if (recovery?.state().phase === 'reconciling') {
          try {
            recoveryEvents.push({ channel, payload })
          } catch (error) {
            reconcileWait?.reject(error as Error)
          }
          return
        }
        deliverRuntimeEvent({ channel, payload })
      },
      onDeliveryFailure: (failure) => {
        if (attached !== client || !attached) return
        const sender = failure.clientId ? relay?.documentFor(failure.clientId) : undefined
        if (sender) markStale(sender)
        else
          for (const window of BrowserWindow.getAllWindows())
            if (isMainWindow(window)) markStale(window.webContents)
      },
      onDisconnect: () => {
        if (attached !== client || !attached) return
        if (!ready) reportError(new Error('Desktop connection was lost during startup.'))
        preview?.dispose()
        notifications.dispose()
        reconcileWait?.reject(new Error('Desktop disconnected during recovery.'))
        if (plannedRelaunch && !relaunchConfirmation) {
          plannedRelaunch = false
          recovery?.setClosing(false)
          recovery?.disconnect(attached)
          reportError(
            new Error('The Runtime disconnected before its relaunch response could be delivered.')
          )
        } else if (!plannedRelaunch && !runtimeStopped && !updateCommitted) {
          recovery?.disconnect(attached)
          // The backend process usually survives a broken desktop socket. Retry the same
          // attachment automatically instead of leaving the renderer polling a dead transport
          // until someone clicks Reconnect.
          autoReconnectRef.current?.start()
        }
      }
    })
    return attached
  }
  while (true) {
    try {
      client = await connectDesktopRuntimeForStartup({
        connect: attach,
        version: app.getVersion(),
        // The old Runtime is waited out (or stopped after identity proof) by the launcher.
        replaceRuntime: launchInitialBackend
      })
      startupBlocked = false
      startupFailure = undefined
      break
    } catch (error) {
      if (!(error instanceof DesktopRuntimeStartupError)) throw error
      await waitForStartupRetry(error)
    }
  }
  const makeRecovery = (): ReturnType<typeof createDesktopRuntimeRecovery> =>
    createDesktopRuntimeRecovery({
      client: client!,
      startedProcess: launch.startedProcess,
      connect: attach,
      activate: async (candidate, signal, readyForSnapshots) => {
        preview?.dispose()
        notifications.dispose()
        client = candidate
        notifications = makeNotifications()
        const candidatePreview = await createDesktopPreviewProxy(configRoot, candidate.processId())
        if (signal.aborted) {
          candidatePreview.dispose()
          throw new Error('Desktop recovery canceled.')
        }
        preview = candidatePreview
        installRelay()
        const [locale, settings] = await Promise.all([
          candidate.invokeHost('locale:snapshot') as Promise<LocalePreferenceSnapshot>,
          candidate.invokeHost('settings:get-settings') as Promise<SettingsSnapshot>
        ])
        if (signal.aborted) throw new Error('Desktop recovery canceled.')
        await i18n.changeLanguage(locale.locale)
        signal.throwIfAborted()
        deliverRuntimeEvent({ channel: 'locale:changed', payload: locale })
        deliverRuntimeEvent({ channel: 'settings:changed', payload: settings })
        recoveryEvents.clear()
        const epoch = recovery!.state().epoch
        await new Promise<void>((resolve, reject) => {
          const windows = BrowserWindow.getAllWindows().filter(
            (window) => !window.isDestroyed() && isMainWindow(window)
          )
          const pending = new Map(
            windows.map((window) => [window.webContents.id, window.webContents.mainFrame])
          )
          const removals: (() => void)[] = []
          const cleanup = (): void => {
            for (const remove of removals) remove()
          }
          const aborted = (): void => {
            cleanup()
            reject(new Error('Desktop recovery canceled.'))
          }
          signal.addEventListener('abort', aborted, { once: true })
          removals.push(() => signal.removeEventListener('abort', aborted))
          reconcileWait = {
            epoch,
            pending,
            resolve: () => {
              cleanup()
              resolve()
            },
            reject: (error) => {
              cleanup()
              reject(error)
            }
          }
          for (const window of windows) {
            const sender = window.webContents
            const id = sender.id
            const closed = (): void => {
              pending.delete(id)
              if (pending.size === 0 && reconcileWait?.epoch === epoch) reconcileWait.resolve()
            }
            sender.once('destroyed', closed)
            removals.push(() => sender.removeListener('destroyed', closed))
          }
          readyForSnapshots()
          if (pending.size === 0) reconcileWait.resolve()
        }).finally(() => {
          if (reconcileWait?.epoch === epoch) reconcileWait = undefined
        })
        // Old snapshot failures are repaired; new replay failures must remain invalidated.
        staleWindows.clear()
        await recoveryEvents.drain({
          load: candidate.loadSessionForEvent,
          deliver: deliverRuntimeEvent,
          signal
        })
        candidate.notificationView('window-created')
        refreshAppTrayNavigation(tray)
      },
      discard: (candidate) => {
        if (client !== candidate) return
        preview?.dispose()
        notifications.dispose()
        relay?.uninstall()
      },
      onState: (next) => {
        autoReconnectRef.current?.observe(next)
        for (const window of BrowserWindow.getAllWindows()) {
          if (!isMainWindow(window) || window.webContents.isDestroyed()) continue
          const sender = window.webContents
          try {
            sender.send(
              DESKTOP_RUNTIME_RECOVERY_CHANNELS.stateChanged,
              next.phase === 'connected' && staleWindows.has(sender.id)
                ? { ...next, phase: 'disconnected', epoch: next.epoch + 1 }
                : next
            )
          } catch {
            markStale(sender)
          }
        }
      }
    })
  let recovery = makeRecovery()
  autoReconnectRef.current = createDesktopRuntimeAutoReconnect({
    state: () => recovery!.state(),
    reconnect: () => recovery!.reconnect(),
    // Startup owns its own retry loop. Updates, planned relaunches, and shutdown must never race a
    // recovery attachment against a deliberately stopped Runtime.
    canAttempt: () => ready && !plannedRelaunch && !updateCommitted && !runtimeStopped
  })
  if (client.ownsRuntime())
    launch.startedProcess?.once('exit', () => {
      if (headless && !updateCommitted && !plannedRelaunch) app.exit(0)
      else if (client && !updateCommitted && !plannedRelaunch) {
        recovery!.disconnect(client)
        autoReconnectRef.current?.start()
      }
    })
  const requireRecoveryFrame = (event: import('electron').IpcMainInvokeEvent): void => {
    if (
      !isApplicationWindow(event.sender) ||
      !event.senderFrame ||
      event.senderFrame !== event.sender.mainFrame
    )
      throw new Error('Desktop recovery requires the main application frame.')
  }
  ipcMainHandle(DESKTOP_RUNTIME_RECOVERY_CHANNELS.getState, (event) => {
    requireRecoveryFrame(event)
    const state = recovery!.state()
    return state.phase === 'connected' && staleWindows.has(event.sender.id)
      ? { ...state, phase: 'disconnected', epoch: state.epoch + 1 }
      : state
  })
  ipcMainHandle(DESKTOP_RUNTIME_RECOVERY_CHANNELS.reconnect, (event) => {
    requireRecoveryFrame(event)
    if (staleWindows.has(event.sender.id) && recovery!.state().phase === 'connected') {
      client!.close()
      recovery!.disconnect(client!)
    }
    return recovery!.reconnect()
  })
  ipcMainHandle(
    DESKTOP_RUNTIME_RECOVERY_CHANNELS.reconciled,
    (event, epoch: number, success: boolean) => {
      requireRecoveryFrame(event)
      const waiting = reconcileWait
      if (
        !waiting ||
        waiting.epoch !== epoch ||
        waiting.pending.get(event.sender.id) !== event.senderFrame
      )
        return
      if (success !== true) {
        waiting.reject(new Error('Desktop state refresh failed.'))
        return
      }
      waiting.pending.delete(event.sender.id)
      if (waiting.pending.size === 0) waiting.resolve()
    }
  )
  let disconnectedQuit: Promise<void> | undefined
  const quitDisconnected = (): Promise<void> =>
    (disconnectedQuit ??= Promise.resolve()
      .then(async () => {
        recovery.setClosing(true)
        const result = await dialog.showMessageBox({
          type: 'warning',
          buttons: [translate('Cancel'), translate('Quit app')],
          defaultId: 0,
          cancelId: 0,
          message: translate('Quit while disconnected?'),
          detail: translate(
            'Unsaved changes may be lost. Submitted operations may have completed. The backend will not be stopped.'
          )
        })
        if (result.response !== 1) {
          // Match ordinary quit cancellation: a no-tray desktop must retain a reachable window.
          if (process.platform !== 'darwin' && !tray && getMainWindow()?.isDestroyed())
            showMainWindow?.()
          return
        }
        client?.close()
        app.exit(0)
      })
      .finally(() => {
        disconnectedQuit = undefined
        recovery.setClosing(false)
      }))
  ipcMainHandle(DESKTOP_RUNTIME_RECOVERY_CHANNELS.quit, (event) => {
    requireRecoveryFrame(event)
    if (
      !disconnectedQuit &&
      recovery.state().phase === 'connected' &&
      !staleWindows.has(event.sender.id)
    ) {
      app.quit()
      return
    }
    return quitDisconnected().catch(reportError)
  })
  cleanupStartupClient = async () => {
    retainShutdownLease(await client!.quit())
  }
  if (startupQuitRequested) {
    retainShutdownLease(await client.quit())
    cleanupStartupClient = undefined
    app.exit(0)
    return
  }
  const locale = (await client.invokeHost('locale:snapshot')) as LocalePreferenceSnapshot
  await i18n.changeLanguage(locale.locale)
  installRelay()
  // The startup shell mounts before the Node runtime is attached. Its early locale initialization
  // can race the relay and fail silently, so publish the authoritative snapshot once IPC is usable.
  deliverRuntimeEvent({ channel: 'locale:changed', payload: locale })
  ipcMainHandle('settings:list-app-icons', () =>
    buildAppIconPreviews(nativeImage, iconVariantPaths)
  )
  icons = createAppIconController({
    electron: { app, getAllWindows: () => BrowserWindow.getAllWindows(), nativeImage, nativeTheme },
    variantPaths: iconVariantPaths,
    initialVariant: 'light'
  })
  ipcMainHandle(DATABASE_STARTUP_CHANNELS.retry, async () => {
    await client!.retryStartup()
    await readiness
    return state
  })
  ipcMainHandle(DATABASE_STARTUP_CHANNELS.recoverForeignDatabase, async () => {
    await client!.recoverForeignDatabase()
    await readiness
    return state
  })
  ipcMainHandle(DATABASE_STARTUP_CHANNELS.quit, () => {
    // Until the database gate releases the application shell, no renderer persistence owner exists.
    // Sending this through the ordinary quit path would wait for a flush response that cannot come,
    // abort the quit, and strand the user on the startup screen. A migration still owns the data
    // directory, so the gate never offers quit in that phase.
    if (state.phase === 'ready') {
      app.quit()
      return
    }
    if (state.phase !== 'migrating') void exitFromStartup()
  })
  const { createCliCommandOwner, registerCliInstallIpcHandlers } = await import('./cli-install/ipc')
  const backendPaths = desktopBackendPaths({
    applicationPath: app.getAppPath(),
    resourcesPath: process.resourcesPath,
    packaged: app.isPackaged
  })
  const cliOwner = createCliCommandOwner(() => ({
    platform: process.platform,
    appExecPath: process.execPath,
    nodeExecPath: backendPaths.cliCommand,
    cliEntryPath: backendPaths.cliEntry,
    electronAsNode: backendPaths.cliElectronAsNode,
    appImagePath: process.env.APPIMAGE,
    packaged: app.isPackaged,
    homeDir: app.getPath('home'),
    userDataDir: profilePath,
    pathVar: process.env.PATH ?? ''
  }))
  registerCliInstallIpcHandlers(cliOwner)
  void cliOwner.ensureCurrent()
  const { createUpdateStrategy } = await import('./update/create-strategy')
  const { registerUpdateIpcHandlers } = await import('./update/ipc')
  const { startUpdateScheduler } = await import('./update/scheduler')
  const { installElectronNetwork } = await import('./runtime-network-electron')
  const { installElectronBroadcast } = await import('./renderer-broadcast-electron')
  await installElectronNetwork()
  const removeNativeBroadcast = installElectronBroadcast()
  let rendererPreparedForUpdate = false
  const flushUpdateRenderer = createElectronSessionPersistenceFlush(() => getMainWindow())
  let preparedMacInstallation: PreparedMacInstallation | undefined
  const isLegacyInstall = (status: { localPath?: string }): boolean =>
    !status.localPath || !usesSupervisedInstall(process.platform, status.localPath)
  const updateIntegration = createDesktopUpdateIntegration({
    location: { installationRoot: installationRootForEntry(backendPaths.entry) },
    client: () => client!,
    currentVersion: app.getVersion(),
    allowedProcessIds: allowedInstallationProcessIds,
    installerHandlesOccupancy: process.platform === 'win32',
    preparedDebGate: () => preparedMacInstallation?.debGate,
    verifyInstallerReady: async () => {
      const gate = preparedMacInstallation?.debGate
      if (gate && (await inspectDebSystemdGate(gate)) !== 'waiting')
        throw new Error(
          'The authorized package gate is no longer ready. Cancel this update and prepare it again.'
        )
    },
    legacyInstall: isLegacyInstall,
    flushRenderer: async (phase) => {
      const outcome = await flushUpdateRenderer()
      diagnostics.log.info('update renderer persistence', { phase, outcome })
      if (outcome !== 'completed')
        throw new UpdateLifecycleError(
          'install-failed',
          'Your changes could not be saved. The update was stopped; keep the app open and try again.'
        )
      rendererPreparedForUpdate = phase === 'final'
    },
    verifyArtifact: async (status, signal) => {
      if (!status.localPath || !status.latest)
        throw new UpdateLifecycleError(
          'installation-busy',
          'This update channel cannot verify the complete replacement installation.',
          {
            phase: 'preparing',
            runtime: 'running',
            installation: 'unchanged',
            canCancel: true,
            canRecover: false,
            canRetryInstall: false,
            detail: 'unsupported-channel'
          }
        )
      assertInstallationChannelCertified(
        installationChannelFor(process.platform, status.localPath) ?? 'linux-deb'
      )
      if (process.platform === 'darwin') {
        if (preparedMacInstallation) {
          await discardPreparedMacInstallation(preparedMacInstallation)
          preparedMacInstallation = undefined
        }
        preparedMacInstallation = await prepareSupervisedMacInstallation({
          archive: status.localPath,
          targetVersion: status.latest,
          installationRoot: installationRootForEntry(backendPaths.entry),
          sha512: status.artifactSha512,
          signal
        })
        return preparedMacInstallation.manifest
      }
      if (process.platform === 'linux' && process.env.APPIMAGE && status.artifactSha512) {
        if (preparedMacInstallation) {
          await discardPreparedMacInstallation(preparedMacInstallation)
          preparedMacInstallation = undefined
        }
        preparedMacInstallation = await prepareSupervisedAppImageInstallation({
          archive: status.localPath,
          targetVersion: status.latest,
          installationRoot: installationRootForEntry(backendPaths.entry),
          sha512: status.artifactSha512,
          runtimeNode: backendPaths.command,
          signal
        })
        return preparedMacInstallation.manifest
      }
      if (
        status.artifactSha512 &&
        process.platform === 'linux' &&
        status.localPath.toLowerCase().endsWith('.deb')
      ) {
        if (preparedMacInstallation) {
          await discardPreparedMacInstallation(preparedMacInstallation)
          preparedMacInstallation = undefined
        }
        const installerOptions = {
          archive: status.localPath,
          targetVersion: status.latest,
          installationRoot: installationRootForEntry(backendPaths.entry),
          sha512: status.artifactSha512,
          runtimeNode: backendPaths.command,
          currentExecutable: process.execPath,
          signal
        }
        preparedMacInstallation = await prepareSupervisedDebInstallation(installerOptions)
        return preparedMacInstallation.manifest
      }
      throw new UpdateLifecycleError(
        'installation-busy',
        'This installer channel does not yet provide a supervised completion receipt.',
        {
          phase: 'preparing',
          runtime: 'running',
          installation: 'unchanged',
          canCancel: true,
          canRecover: false,
          canRetryInstall: false,
          detail: 'unsupported-channel'
        }
      )
    },
    validateConfiguration: (config) => {
      // Attachment permits file-backed credentials, but an interactive replacement Desktop cannot
      // silently change their storage mode or the Chromium profile selected during preflight.
      if (
        config.credentialStore !== getCredentialStore() ||
        config.profilePath !== profilePath ||
        config.configRoot !== configRoot ||
        (config.passwordStore ?? '') !== app.commandLine.getSwitchValue('password-store')
      )
        throw new UpdateLifecycleError(
          'runtime-configuration-unsupported',
          'This Desktop cannot safely preserve the running service configuration.'
        )
    },
    setClosing: (closing) => {
      recovery.setClosing(closing)
      autoReconnectRef.current?.setClosing(closing)
      if (!closing) {
        rendererPreparedForUpdate = false
        notifyRendererSessionPersistenceFlushAborted(() => getMainWindow())
      }
    },
    retainLease: retainShutdownLease,
    onProgress: (status) => update.publishLifecycleStatus?.(status),
    onStopped: () => {
      runtimeStopped = true
    },
    onHandoff: (status) => {
      updateCommitted = true
      if (status.latest)
        desktopHealthReporter?.recordUpdateInstallStarted({
          fromVersion: status.current,
          toVersion: status.latest
        })
    },
    reconnectOriginal: async () => {
      const previous = client!
      const identity = previous.runtimeInfo()
      recovery.setClosing(false)
      recovery.disconnect(previous)
      const result = await recovery.reconnect()
      if (
        result.phase !== 'connected' ||
        client!.processId() !== previous.processId() ||
        client!.runtimeInfo().generation !== identity.generation
      )
        throw new Error(
          'The original service could not be reconnected. Check its shutdown logs before recovery.'
        )
      await verifyDesktopRecoveryReadiness(client!, identity.startupOptions)
    },
    restart: async (config: RuntimeStartupOptions) => {
      shutdownLease?.release()
      shutdownLease = undefined
      client?.close()
      preview?.dispose()
      notifications.dispose()
      relay?.uninstall()
      ready = false
      launch = await startOrAttachDesktopBackend({
        configRoot: config.configRoot,
        profilePath: config.profilePath,
        version: app.getVersion(),
        ...backendPaths,
        packaged: app.isPackaged,
        args: [
          `--credential-store=${config.credentialStore}`,
          ...(config.passwordStore ? [`--password-store=${config.passwordStore}`] : []),
          `--serve=${config.port}`
        ]
      })
      startedBackend = launch.startedProcess
      client = await attach()
      notifications = makeNotifications()
      await verifyDesktopRecoveryReadiness(client, config)
      runtimeStopped = false
      updateCommitted = false
      recovery = makeRecovery()
      autoReconnectRef.current?.setClosing(false)
      autoReconnectRef.current?.observe(recovery.state())
      publishStartup(client.startupState())
      await readiness
      for (const window of BrowserWindow.getAllWindows())
        if (isMainWindow(window)) window.webContents.reload()
    }
  })
  const update = createUpdateStrategy(process.platform, {
    translate,
    isWindowsStore: process.windowsStore === true,
    getStartupOptions: () => client!.runtimeInfo().startupOptions,
    ...updateIntegration,
    cancelInstall: async () => {
      if (preparedMacInstallation?.debGate)
        await cancelDebSystemdGate(preparedMacInstallation.debGate)
      const result = await updateIntegration.cancelInstall!()
      if (preparedMacInstallation) {
        await discardPreparedMacInstallation(preparedMacInstallation)
        preparedMacInstallation = undefined
      }
      return result
    },
    ...(['darwin', 'linux', 'win32'].includes(process.platform)
      ? {
          executeInstall: async (status, options) => {
            const operationId = status.recovery?.operationId
            if (isLegacyInstall(status)) return 'legacy' as const
            if (!preparedMacInstallation || !operationId)
              throw new UpdateLifecycleError(
                'install-failed',
                'The prepared installer is unavailable.'
              )
            await launchPreparedMacInstaller(
              { installationRoot: installationRootForEntry(backendPaths.entry) },
              operationId,
              preparedMacInstallation,
              { desktopPid: process.pid, relaunch: options.relaunch ?? true }
            )
            app.exit(0)
            return undefined
          }
        }
      : {})
  })
  registerUpdateIpcHandlers(update, undefined, requireRecoveryFrame)
  const stopUpdates = startUpdateScheduler(update)
  app.once('will-quit', () => {
    stopUpdates()
    removeNativeBroadcast()
  })
  const settings = async (): Promise<SettingsSnapshot> =>
    client!.invokeHost('settings:get-settings') as Promise<SettingsSnapshot>
  let work: DesktopShutdownWork | undefined
  let admission: Promise<unknown> = Promise.resolve()
  app.removeListener('before-quit', holdStartupQuit)
  app.on('before-quit', (event) => {
    // Preserve committed teardown; an idle disconnected shell must also be quittable without a window.
    if (updateCommitted || runtimeStopped || plannedRelaunch) return
    const state = recovery.state()
    if (currentApplicationShutdownTrigger() === 'system' && state.phase !== 'connected') {
      // OS shutdown cannot wait for consent or an unreachable backend, including an open quit dialog.
      event.preventDefault()
      client?.close()
      app.exit(0)
      return
    }
    if (!disconnectedQuit && (state.phase === 'connected' || state.closing)) return
    event.preventDefault()
    void quitDisconnected().catch(reportError)
  })
  const finishedStartupWindow = startupWindow ?? earlyMainWindow
  startupWindow = undefined
  const lifecycle = installAppLifecycle({
    app,
    createInitialWindow: !headless,
    ...(finishedStartupWindow && !headless ? { initialWindow: finishedStartupWindow } : {}),
    createMainWindow: (options) => createMainWindow(options, translate),
    configureMainWindow,
    createTray: (handlers) =>
      (tray = createAppTray({
        ...handlers,
        iconPath: trayIconPath,
        templateIconPath: process.platform === 'darwin' ? trayMacTemplate : undefined,
        variantIconPaths: trayVariantIconPaths,
        translate,
        getNavigationSessions: async () =>
          ready
            ? ((await client!.invokeHost(
                'desktop:tray-sessions'
              )) as import('./tray-navigation').TrayNavigationSession[])
            : [],
        getRunningSessions: () => work?.sessions ?? [],
        onOpenSession: (id) => {
          handlers.onShow()
          void client!
            .invokeHost('desktop:open-session', [id])
            .then(() => getMainWindow()?.webContents.send('notifications:open-session'))
            .catch(reportError)
        }
      })),
    quit: () => app.quit(),
    countWindows: () => BrowserWindow.getAllWindows().length,
    isMigrationInProgress: () => false,
    refreshQuitState: async () => {
      if (runtimeStopped) return false
      if (recovery!.state().phase !== 'connected')
        throw new Error('Use the connection notice to quit while disconnected.')
      if (!client!.ownsRuntime() || !ready) return false
      let next = (await client!.lifecycle({ operation: 'inspect' })) as DesktopShutdownWork
      if (next.migrationActive) {
        const confirmed =
          currentApplicationShutdownTrigger() === 'system' ||
          (
            await dialog.showMessageBox({
              type: 'warning',
              buttons: [translate('Keep waiting'), translate('Quit anyway')],
              defaultId: 0,
              cancelId: 0,
              title: translate('Move in progress'),
              message: translate('Soma is still moving your data.'),
              detail: translate(
                'Your data is safe either way, but quitting now leaves the move unfinished — you may need to start it again. Keep the app open until it finishes.'
              )
            })
          ).response === 1
        if (!confirmed) throw new Error('The data move is still running. The desktop remains open.')
        await client!.lifecycle({ operation: 'cancel-migration' })
        next = (await client!.lifecycle({ operation: 'inspect' })) as DesktopShutdownWork
      }
      const changed = work?.fingerprint !== next.fingerprint
      work = next
      return changed
    },
    detectActiveSessions: () => work?.sessions ?? [],
    hasActiveReviewerWork: () => work?.reviewerActive ?? false,
    getActiveSettingsInstallId: () => work?.settingsInstallId,
    holdSettingsInstallAdmission: () => {
      recovery!.setClosing(true)
      if (!runtimeStopped && client!.ownsRuntime() && ready)
        admission = client!.lifecycle({ operation: 'hold' })
      void admission.catch(() => undefined)
      return () => {
        recovery!.setClosing(false)
        if (!runtimeStopped && client!.ownsRuntime() && ready)
          void client!.lifecycle({ operation: 'release' }).catch((error) => {
            // Rollback is best effort during OS-owned exit; a native modal must not prevent exit.
            if (currentApplicationShutdownTrigger() === 'system')
              bootstrapLog.error('quit admission release failed', {
                error: projectDiagnosticError(error, { configRoot, home: app.getPath('home') })
              })
            else reportError(error)
          })
      }
    },
    prepareForQuit: async () => {
      await admission
      if (!runtimeStopped && client!.ownsRuntime() && ready && work)
        return (await client!.lifecycle({
          operation: 'prepare',
          fingerprint: work.fingerprint
        })) as 'completed' | 'timeout' | 'failed'
      return undefined
    },
    abortQuitPreparation: async (reason) => {
      try {
        if (!runtimeStopped && client!.ownsRuntime() && ready)
          await client!.lifecycle({ operation: 'abort' })
      } finally {
        recovery!.setClosing(false)
        notifyRendererSessionPersistenceFlushAborted(() => getMainWindow(), reason)
      }
    },
    flushSessionPersistence: createElectronSessionPersistenceFlush(() => getMainWindow()),
    rendererPersistencePreparedForUpdate: () => rendererPreparedForUpdate && runtimeStopped,
    createConfirmClose: (getWindow) =>
      createElectronCloseConfirm(
        getWindow,
        {
          get: async () => (ready ? (await settings()).closePreference : undefined),
          set: async (preference) => {
            await client!.invokeHost('settings:set-close-preference', [preference])
          }
        },
        translate
      ),
    onAppearanceChanged: (appearance) => icons?.setAppearance(appearance),
    log: diagnostics.log,
    flushLogs,
    requireCleanBackendShutdown: true,
    onQuitError: (error) => {
      recovery!.setClosing(false)
      reportError(error)
    },
    shutdownBackends: async () => {
      if (!runtimeStopped) retainShutdownLease(await client!.quit())
      preview?.dispose()
      notifications.dispose()
      visibility.dispose()
      relay?.uninstall()
    },
    beforeExit: async () => {
      const { completeMacInstallationHandoff } = await import('./mac-installation')
      completeMacInstallationHandoff()
    }
  })
  // The lifecycle adopts the window created before backend startup, so exactly one window and one
  // startup surface exist from first paint to the workspace. Only a headless launch, which never
  // shows that window, tears it down here.
  if (headless) finishedStartupWindow?.destroy()
  lifecycleInstalled = true
  showMainWindow = lifecycle.showMainWindow
  getMainWindow = lifecycle.getMainWindow
  isMainWindowHidden = lifecycle.isMainWindowHidden
  requestSystemShutdown = lifecycle.onSystemShutdown
  somaCaseDeepLinkBridge = createSomaCaseDeepLinkMainBridge({
    delivery: somaCaseLinks,
    showMainWindow: () => {
      const window = showMainWindow?.() ?? getMainWindow()
      return window
    },
    log: {
      warn: (message, details) => bootstrapLog.warn(message, details)
    }
  })
  app.once('will-quit', () => somaCaseDeepLinkBridge?.dispose())
  flushSomaCaseDeepLinks()
  const watchedSomaCaseDeepLinkWindows = new WeakSet<WebContents>()
  const watchSomaCaseDeepLinkRenderer = (window: BrowserWindow): void => {
    if (!isMainWindow(window) || window.webContents.isDestroyed()) return
    if (watchedSomaCaseDeepLinkWindows.has(window.webContents)) return
    watchedSomaCaseDeepLinkWindows.add(window.webContents)

    window.webContents.on('did-start-navigation', (details) => {
      if (details.isMainFrame && !details.isSameDocument) markSomaCaseDeepLinkRendererUnavailable()
    })
    window.webContents.on('render-process-gone', () => {
      markSomaCaseDeepLinkRendererUnavailable()
    })
  }
  for (const window of BrowserWindow.getAllWindows()) watchSomaCaseDeepLinkRenderer(window)
  for (const window of BrowserWindow.getAllWindows()) system.bindWindow(window)
  app.on('browser-window-created', (_event, window) => {
    system.bindWindow(window)
    // Electron emits this during the BrowserWindow constructor, before the lifecycle registers the
    // window as the main window. Re-check after construction has finished.
    queueMicrotask(() => watchSomaCaseDeepLinkRenderer(window))
    if (ready) client?.notificationView('window-created')
  })
  app.on('browser-window-focus', () => {
    if (ready) client?.notificationView('focus')
  })
  acceptStartupEvents = true
  publishStartup(client.startupState())
  await readiness
  if (preservedStartupOptions && !windowsUpdateAlreadyConfirmed) {
    try {
      await verifyDesktopRecoveryReadiness(client, preservedStartupOptions)
      await completeVerifiedStartup?.()
      // Stopping an older service is not an installation recovery; publish only a real outcome.
      if (verifiedStartupOutcome)
        update.publishLifecycleStatus?.({
          outcome: verifiedStartupOutcome,
          reason: undefined,
          recovery: undefined,
          error: undefined
        })
      publishRuntimeStartup({ phase: 'ready' })
    } catch (error) {
      const issue = {
        reason: 'startup-recovery-required' as const,
        desktopVersion: app.getVersion(),
        canStop: false,
        canRecover: true,
        diagnostics: JSON.stringify(
          projectDiagnosticError(error, { configRoot, home: app.getPath('home') })
        )
      }
      startupFailure = new DesktopRuntimeStartupError(
        issue,
        'The original data is not ready.',
        undefined,
        async () => {
          await verifyDesktopRecoveryReadiness(client!, preservedStartupOptions!, 60_000, true)
          await completeVerifiedStartup?.()
          publishRuntimeStartup({ phase: 'ready' })
        }
      )
      publishRuntimeStartup({ phase: 'blocked', issue })
    }
  } else publishRuntimeStartup({ phase: 'ready' })
  if (process.platform === 'win32') {
    const timer = setTimeout(() => {
      void cleanupWindowsUpdateHandoffs(app.getPath('appData')).catch((error) =>
        bootstrapLog.warn('Update presentation cleanup deferred', diagnosticErrorFields(error))
      )
    }, 5000)
    timer.unref()
  }
  if (secondInstancePending) showMainWindow()
  const { isReadOnlyMacInstallation, showMacInstallationGuidance } =
    await import('./mac-installation')
  if (isReadOnlyMacInstallation()) void showMacInstallationGuidance('startup')
  cleanupStartupClient = undefined
  diagnostics.operation.complete()
}
void startDesktop().catch(async (error: unknown) => {
  desktopHealthReporter?.reportStartup(
    'failed',
    error instanceof CredentialIdentityError
      ? 'credential_identity_failed'
      : error instanceof DesktopBackendStartupError
        ? 'backend_startup_failed'
        : 'unexpected_startup_failure'
  )
  await desktopHealthReporter?.flush().catch(() => undefined)
  bootstrapLog.error('desktop startup failed', {
    ...diagnosticErrorFields(error),
    phase: bootstrapPhase,
    ...(error instanceof CredentialIdentityError ? { recoveryReason: error.reason } : {})
  })
  const message =
    error instanceof CredentialIdentityError
      ? credentialRecoveryMessage(error, app.getPreferredSystemLanguages())
      : error instanceof Error
        ? error.message
        : String(error)
  // Failed identity preflight must not yield to Chromium's profile/key initialization.
  if (!app.isReady()) {
    dialog.showErrorBox(APP_NAME, message)
    app.exit(1)
    return
  }
  await reportApplicationStartupFailure({ operation: startupDiagnostics, error, flush: flushLogs })
  try {
    await cleanupStartupClient?.()
  } catch (cleanupError) {
    bootstrapLog.error('startup backend cleanup failed', diagnosticErrorFields(cleanupError))
    await flushLogs()
  }
  if (error instanceof DesktopBackendStartupError) {
    await recoverDesktopBackendStartup(error)
    return
  }
  dialog.showErrorBox(APP_NAME, message)
  app.exit(1)
})
