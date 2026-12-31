import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

import { APP } from '../shared/app-config'

const projectRoot = resolve(__dirname, '../..')
const displayName = 'Soma'
const appId = 'top.restin.soma'

describe('app display branding', () => {
  it('uses the Soma display name in shell and workspace surfaces', () => {
    const mainSource = readFileSync(resolve(projectRoot, 'src/main/index.ts'), 'utf8')
    const windowsSource = readFileSync(resolve(projectRoot, 'src/main/windows.ts'), 'utf8')
    const rendererHtmlSource = readFileSync(resolve(projectRoot, 'src/renderer/index.html'), 'utf8')
    const builderSource = readFileSync(resolve(projectRoot, 'electron-builder.yml'), 'utf8')
    const packageSource = readFileSync(resolve(projectRoot, 'package.json'), 'utf8')
    // The product name now anchors the home screen brand (the workspace sidebar shows the project).
    const homePageSource = readFileSync(
      resolve(projectRoot, 'src/renderer/src/pages/home/HomePage.tsx'),
      'utf8'
    )

    expect(mainSource).toContain(`const APP_NAME = '${displayName}'`)
    expect(windowsSource).toContain(`title: '${displayName}'`)
    expect(rendererHtmlSource).toContain(`<title>${displayName}</title>`)
    expect(builderSource).toContain(`productName: ${displayName}`)
    expect(builderSource).toContain(`CFBundleName: ${displayName}`)
    // Finder uses the installation label; CFBundleName stays aligned with Electron Helpers.
    expect(builderSource).toContain('CFBundleDisplayName: Soma')
    expect(builderSource).toContain('name: Soma.app')
    expect(packageSource).toContain(`"productName": "${displayName}"`)
    expect(homePageSource).toContain(displayName)
  })

  it('uses the Soma app identifier for packaged and window integration metadata', () => {
    const mainSource = readFileSync(resolve(projectRoot, 'src/main/index.ts'), 'utf8')
    const builderSource = readFileSync(resolve(projectRoot, 'electron-builder.yml'), 'utf8')

    expect(mainSource).toContain(`const APP_USER_MODEL_ID = '${appId}'`)
    expect(builderSource).toContain(`appId: ${appId}`)
  })

  it('uses Soma-controlled application update discovery without changing runtime asset mirrors', () => {
    expect(APP.update.manifestUrl).toBe('https://soma.restin.top/app/stable/release-manifest.json')
    expect(APP.cdnBaseUrl).toBe('https://statics.aipoch.com/open-science')
    expect(APP.runtimeCdnBaseUrl).toBe('https://soma.restin.top/open-science')
  })

  it('allows the main window to fit common scaled laptop displays', () => {
    const windowsSource = readFileSync(resolve(projectRoot, 'src/main/windows.ts'), 'utf8')

    expect(windowsSource).toContain('const DEFAULT_MAIN_WINDOW_WIDTH = 1280')
    expect(windowsSource).toContain('const DEFAULT_MAIN_WINDOW_HEIGHT = 960')
    expect(windowsSource).toContain('const MIN_MAIN_WINDOW_WIDTH = 760')
    expect(windowsSource).toContain('const MIN_MAIN_WINDOW_HEIGHT = 440')
  })

  it('awaits Electron readiness inside the startup promise chain', () => {
    const mainSource = readFileSync(resolve(projectRoot, 'src/main/index.ts'), 'utf8')

    expect(mainSource).toContain('await app.whenReady()')
    expect(mainSource).not.toContain('app.whenReady().then')
  })
})
