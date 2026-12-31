import { existsSync } from 'node:fs'

import { expect, type Page } from '@playwright/test'

import type { ElectronApp } from './electron-app'

export const deepseekApiKey = process.env.DEEPSEEK_API_KEY
export const deepseekLiveModel = process.env.SOMA_E2E_DEEPSEEK_MODEL ?? 'deepseek-flash'
export const notebookPythonBin = process.env.SOMA_E2E_PYTHON_BIN
export const notebookPythonReady = Boolean(notebookPythonBin && existsSync(notebookPythonBin))

export async function configureLiveNotebook(page: Page, pythonPath: string): Promise<string> {
  const environment = await page.evaluate(async (path) => {
    await window.api.runtime.registerInterpreter('python', path)
    const { python } = await window.api.runtime.listEnvironments()
    const runtime = python.find((entry) => entry.envId === path || entry.interpreterPath === path)
    if (!runtime) throw new Error(`The Notebook interpreter was not registered: ${path}`)
    await window.api.runtime.setEnvironmentEnabled('python', runtime.envId, true)
    return { envId: runtime.envId, interpreterPath: runtime.interpreterPath ?? path }
  }, pythonPath)
  expect(environment.interpreterPath).toBe(pythonPath)
  return environment.envId
}

export async function configureManagedDeepSeek(
  app: ElectronApp,
  key: string,
  model: string,
  defaultPermissionProfile: 'ask' | 'auto' | 'full' = 'auto'
): Promise<Page> {
  let page = await app.completeOnboarding()
  const install = await page.evaluate(async () => {
    const wait = (ms: number): Promise<void> =>
      new Promise((resolve) => setTimeout(resolve, ms))
    const inProgress = (error: unknown): boolean =>
      /Runtime (?:installation|detection) is in progress|Another install is already in progress/iu.test(
        error instanceof Error ? error.message : String(error)
      )

    let preflight: Awaited<ReturnType<typeof window.api.settings.getPreflight>> | undefined
    for (let attempt = 0; attempt < 300; attempt += 1) {
      try {
        preflight = await window.api.settings.getPreflight()
        break
      } catch (error) {
        if (!inProgress(error)) throw error
        await wait(500)
      }
    }
    if (!preflight) throw new Error('Runtime preflight did not settle.')
    if (preflight.opencodeReady) return { alreadyReady: true }

    let lastResult: Awaited<ReturnType<typeof window.api.settings.installOpencode>> | undefined
    for (let attempt = 0; attempt < 300; attempt += 1) {
      try {
        preflight = await window.api.settings.getPreflight()
      } catch (error) {
        if (!inProgress(error)) throw error
        await wait(1_000)
        continue
      }
      if (preflight.opencodeReady) return { alreadyReady: true }
      try {
        lastResult = await window.api.settings.installOpencode({ source: 'managed' })
      } catch (error) {
        if (!inProgress(error)) throw error
        await wait(1_000)
        continue
      }
      if (lastResult.ok) return lastResult
      if (inProgress(lastResult.error)) {
        await wait(1_000)
        continue
      }
      return lastResult
    }
    return (
      lastResult ?? {
        installId: 'not-started',
        ok: false,
        error: 'OpenCode install did not start.'
      }
    )
  })
  expect(install).toBeTruthy()
  if ('ok' in install) {
    expect(install.ok, 'error' in install ? install.error : 'OpenCode install failed').toBe(true)
  }

  page = await app.restart()
  const configured = await page.evaluate(
    async ({ key, model, defaultPermissionProfile }) => {
      const snapshot = await window.api.settings.upsertProvider({
        type: 'official',
        vendorId: 'deepseek',
        name: 'DeepSeek live E2E',
        key,
        model
      })
      const provider = snapshot.providers.find((item) => item.name === 'DeepSeek live E2E')
      if (!provider) throw new Error('The live DeepSeek provider was not persisted.')
      await window.api.settings.setAgentFramework({ id: 'opencode' })
      const validation = await window.api.settings.validateProvider({
        providerId: provider.id,
        model
      })
      if (!validation.ok) {
        throw new Error(
          `DeepSeek validation failed (${validation.category}): ${validation.message ?? 'no message'}`
        )
      }
      await window.api.settings.setActiveProvider({ id: provider.id, model })
      await window.api.settings.setDefaultPermissionProfile({ profile: defaultPermissionProfile })
      return window.api.settings.getPreflight()
    },
    { key, model, defaultPermissionProfile }
  )
  expect(configured.agentFrameworkId).toBe('opencode')
  expect(configured.opencodeReady).toBe(true)
  expect(configured.activeProviderReady).toBe(true)
  return app.restart()
}
