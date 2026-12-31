import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
const mainSource = readFileSync(resolve(__dirname, 'index.ts'), 'utf8')
const backendSource = readFileSync(resolve(__dirname, 'node-entry.ts'), 'utf8')
const before = (first: string, second: string): void => {
  expect(mainSource.indexOf(first), first).toBeGreaterThan(-1)
  expect(mainSource.indexOf(second), second).toBeGreaterThan(mainSource.indexOf(first))
}
describe('single Node runtime production startup', () => {
  it('confirms initial attachment control before creating recovery or enabling the normal lifecycle', () => {
    before('await connectDesktopRuntimeForStartup(', 'const makeRecovery =')
    before('await connectDesktopRuntimeForStartup(', 'const lifecycle = installAppLifecycle(')
    const initialAttachment = mainSource.slice(
      mainSource.indexOf('client = await connectDesktopRuntimeForStartup('),
      mainSource.indexOf('const makeRecovery =')
    )
    expect(initialAttachment).toContain('await waitForStartupRetry(error)')
    expect(initialAttachment).not.toContain('startOrAttachDesktopBackend')
  })
  it('publishes an installation outcome only when an installation recovery actually ran', () => {
    expect(mainSource).not.toContain("installationStartup?.outcome ?? 'recovered'")
    expect(mainSource).toContain('if (verifiedStartupOutcome)')
  })
  it('hands a second shell to its owner before reading Chromium-locked credentials', () => {
    before('app.requestSingleInstanceLock()', 'startupCredentialCiphertexts =')
    before("app.setPath('sessionData', profilePath)", 'app.requestSingleInstanceLock()')
    before('startupCredentialCiphertexts =', 'await app.whenReady()')
    before("app.setPath('userData', profilePath)", "app.setPath('sessionData', profilePath)")
  })
  it('installs native shutdown listeners before launching Node and protects a quit during startup', () => {
    before('await app.whenReady()', 'system.installPowerMonitorListeners()')
    before('system.installPowerMonitorListeners()', 'await startOrAttachDesktopBackend(')
    before("app.on('before-quit', holdStartupQuit)", 'await app.whenReady()')
    before('if (startupQuitRequested)', "app.removeListener('before-quit', holdStartupQuit)")
  })
  it('installs preview handlers in both native sessions before a first window can exist', () => {
    before(
      "session.fromPartition('reviewer-paged-preview')",
      'const lifecycle = installAppLifecycle('
    )
    before('registerOfficePreviewRuntimeProtocol(', 'const lifecycle = installAppLifecycle(')
    before('registerOfficePreviewRuntimeProtocol(', 'earlyMainWindow = createMainWindow(')
    before(
      "session.fromPartition('reviewer-paged-preview')",
      'earlyMainWindow = createMainWindow(undefined, translate)'
    )
  })
  it('paints the product startup window before the Node backend is launched', () => {
    before('let earlyMainWindow', 'await startOrAttachDesktopBackend(')
    before(
      'earlyMainWindow = createMainWindow(undefined, translate)',
      'await startOrAttachDesktopBackend('
    )
    // Both gates read state as soon as the shell mounts, so their IPC must beat the window.
    before('ipcMainHandle(RUNTIME_STARTUP_CHANNELS.getState', 'earlyMainWindow = createMainWindow(')
    before(
      'ipcMainHandle(DATABASE_STARTUP_CHANNELS.getState',
      'earlyMainWindow = createMainWindow('
    )
    expect(mainSource.match(/ipcMainHandle\(RUNTIME_STARTUP_CHANNELS\.getState/g)).toHaveLength(1)
    expect(mainSource.match(/ipcMainHandle\(DATABASE_STARTUP_CHANNELS\.getState/g)).toHaveLength(1)
    // The lifecycle adopts that window instead of creating a second one.
    expect(mainSource).toContain('initialWindow: finishedStartupWindow')
  })
  it('constructs the shared business runtime only in Node and publishes ready after database and Web startup', () => {
    expect(mainSource).not.toMatch(
      /(?:createCoreRuntime|registerIpcHandlers|new SettingsDocumentStore|new LocalePreferenceOwner|prepareApplicationLocations)/
    )
    expect(backendSource).toContain('runtime = await createCoreRuntime(')
    expect(backendSource.indexOf('await waitForVerifiedDatabaseStartup(')).toBeLessThan(
      backendSource.indexOf('runtime = await createCoreRuntime(')
    )
    expect(backendSource.indexOf('await web.ensureStarted(')).toBeLessThan(
      backendSource.indexOf('databaseStartup.complete()')
    )
    before('await connectDesktopRuntime(', 'const lifecycle = installAppLifecycle(')
  })
  it('publishes database readiness before non-blocking native presentation refresh', () => {
    const publishStartup = mainSource.slice(
      mainSource.indexOf('const publishStartup ='),
      mainSource.indexOf('let startupWindow:')
    )
    const publishIndex = publishStartup.indexOf(
      'broadcast(DATABASE_STARTUP_CHANNELS.stateChanged, state)'
    )
    const settingsIndex = publishStartup.indexOf(
      "await client!.invokeHost('settings:get-settings')"
    )
    expect(publishIndex).toBeGreaterThan(-1)
    expect(settingsIndex).toBeGreaterThan(publishIndex)
  })
  it('keeps ACP and MCP helper stdout free of bootstrap logs', () => {
    const helperCheck = backendSource.indexOf('const runtimeHelper = isRuntimeHelper(process.argv)')
    const bootstrapLog = backendSource.indexOf(
      "createLogger('node-runtime').info('runtime module evaluated'"
    )
    expect(helperCheck).toBeGreaterThan(-1)
    expect(bootstrapLog).toBeGreaterThan(helperCheck)
    expect(backendSource.slice(helperCheck, bootstrapLog)).toContain('if (!runtimeHelper)')
  })
  it('treats preview proxy startup as degradable after the backend is ready', () => {
    const publishStartup = mainSource.slice(
      mainSource.indexOf('const publishStartup ='),
      mainSource.indexOf('let startupWindow:')
    )
    expect(publishStartup).toMatch(
      /try\s*\{\s*preview = await createDesktopPreviewProxy[\s\S]*?catch \(error\)[\s\S]*?reportError\(error\)[\s\S]*?installRelay\(\)[\s\S]*?state = next/u
    )
  })
  it('projects authoritative locale without writing it before the renderer imports its historical cache', () => {
    expect(mainSource).toContain("client.invokeHost('locale:snapshot')")
    expect(mainSource).not.toContain("invokeHost('locale:initialize'")
    before('await i18n.changeLanguage(locale.locale)', 'const lifecycle = installAppLifecycle(')
    expect(mainSource).toContain("invokeHost('settings:set-close-preference', [preference])")
  })
})
