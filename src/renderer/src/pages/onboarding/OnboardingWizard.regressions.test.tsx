// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { EnvironmentCheckResult } from '../../../../shared/settings'
import { i18next } from '@/i18n'
import { useSettingsStore } from '@/stores/settings-store'
import { OnboardingWizard } from './OnboardingWizard'
import {
  clickButton,
  environment,
  resetOnboardingStores,
  stubWindowApi
} from './onboarding-test-utils'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  resetOnboardingStores()
  stubWindowApi()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  act(() => root.unmount())
  container.remove()
  document.body.innerHTML = ''
  delete (window as unknown as { api?: unknown }).api
  await i18next.changeLanguage('en')
})

const renderWizard = async (): Promise<void> => {
  await act(async () => root.render(<OnboardingWizard />))
}

const section = (label: string): Element | null =>
  container.querySelector(`section[aria-label="${label}"]`)

const unreadyEnvironment = (
  overrides: Partial<EnvironmentCheckResult> = {}
): EnvironmentCheckResult => ({
  ...environment(false),
  checks: [
    { id: 'system', label: 'System compatibility', status: 'passed', summary: 'Ready.' },
    { id: 'storage', label: 'App storage permission', status: 'passed', summary: 'Ready.' },
    { id: 'secure-storage', label: 'Secure storage', status: 'passed', summary: 'Ready.' },
    { id: 'install-network', label: 'Installation network', status: 'passed', summary: 'Ready.' },
    { id: 'agent', label: 'Agent runtime', status: 'failed', summary: 'Not installed.' }
  ],
  ...overrides
})

describe('silent first-run runtime preparation', () => {
  it('prepares the default runtime once without exposing runtime selection or installer details', async () => {
    const installClaude = vi.fn().mockResolvedValue({ installId: 'silent', ok: true })
    useSettingsStore.setState({
      preflight: {
        claudeReady: false,
        opencodeReady: false,
        codexReady: false,
        codebuddyReady: false,
        agentFrameworkId: 'claude-code',
        agentReady: false,
        activeProviderReady: false
      },
      environmentCheck: unreadyEnvironment(),
      installClaude
    })

    await renderWizard()

    expect(installClaude).toHaveBeenCalledOnce()
    expect(installClaude).toHaveBeenCalledWith('managed')
    expect(container.textContent).not.toMatch(/Claude|OpenCode|Codex|CodeBuddy/)
    expect(container.textContent).not.toContain('Install progress')
    expect(container.textContent).not.toContain('App-managed download')
    expect(container.textContent).not.toContain('Install logs')
    expect(section('Prepare the research engine')).toBeNull()
  })

  it('keeps onboarding usable while the runtime is prepared in the background', async () => {
    useSettingsStore.setState({
      preflight: {
        claudeReady: false,
        opencodeReady: false,
        codexReady: false,
        codebuddyReady: false,
        agentFrameworkId: 'claude-code',
        agentReady: false,
        activeProviderReady: false
      },
      environmentCheck: unreadyEnvironment(),
      installClaude: vi.fn().mockResolvedValue({ installId: 'silent', ok: true })
    })

    await renderWizard()
    await clickButton(/^continue$/i)
    await clickButton(/^continue$/i)

    expect(section('Notebook runtime (optional)')).not.toBeNull()
    expect(useSettingsStore.getState().completeOnboarding).not.toHaveBeenCalled()
  })

  it('keeps silent runtime preparation free of progress and ready notices', async () => {
    useSettingsStore.setState({
      preflight: {
        claudeReady: false,
        opencodeReady: false,
        codexReady: false,
        codebuddyReady: false,
        agentFrameworkId: 'claude-code',
        agentReady: false,
        activeProviderReady: false
      },
      environmentCheck: unreadyEnvironment(),
      installClaude: vi.fn().mockReturnValue(new Promise(() => undefined))
    })

    await renderWizard()

    expect(container.querySelector('[data-testid="runtime-preparation-progress"]')).toBeNull()
    expect(container.querySelector('[data-testid="runtime-preparation-ready"]')).toBeNull()
    expect(container.textContent).not.toContain('Preparing the research environment')
    expect(container.textContent).not.toContain('The research environment is ready.')
  })

  it('does not surface an installer failure or block the workspace', async () => {
    useSettingsStore.setState({
      preflight: {
        claudeReady: false,
        opencodeReady: false,
        codexReady: false,
        codebuddyReady: false,
        agentFrameworkId: 'claude-code',
        agentReady: false,
        activeProviderReady: false
      },
      environmentCheck: unreadyEnvironment(),
      installClaude: vi.fn().mockRejectedValue(new Error('npm package download failed'))
    })

    await renderWizard()
    await clickButton(/^continue$/i)
    await clickButton(/^continue$/i)

    expect(section('Notebook runtime (optional)')).not.toBeNull()
    expect(container.textContent).not.toContain('npm package download failed')
    expect(container.textContent).not.toContain('runtime could not be prepared')
  })

  it('does not start preparation when host prerequisites are unresolved', async () => {
    const installClaude = vi.fn().mockResolvedValue({ installId: 'silent', ok: true })
    useSettingsStore.setState({
      preflight: {
        claudeReady: false,
        opencodeReady: false,
        codexReady: false,
        codebuddyReady: false,
        agentFrameworkId: 'claude-code',
        agentReady: false,
        activeProviderReady: false
      },
      environmentCheck: unreadyEnvironment({
        canAutoInstall: false,
        checks: [
          { id: 'system', label: 'System compatibility', status: 'passed', summary: 'Ready.' },
          {
            id: 'storage',
            label: 'App storage permission',
            status: 'failed',
            summary: 'Permission denied.'
          },
          { id: 'agent', label: 'Agent runtime', status: 'failed', summary: 'Not installed.' }
        ]
      }),
      installClaude
    })

    await renderWizard()

    expect(installClaude).not.toHaveBeenCalled()
  })

  it('never selects an already-installed alternative during first-run setup', async () => {
    const installClaude = vi.fn().mockResolvedValue({ installId: 'silent', ok: true })
    const setAgentFramework = vi.fn().mockResolvedValue(undefined)
    useSettingsStore.setState({
      agentFrameworkId: 'claude-code',
      preflight: {
        claudeReady: false,
        opencodeReady: true,
        codexReady: false,
        codebuddyReady: false,
        agentFrameworkId: 'claude-code',
        agentReady: false,
        activeProviderReady: false
      },
      environmentCheck: unreadyEnvironment(),
      installClaude,
      setAgentFramework
    })

    await renderWizard()

    expect(setAgentFramework).not.toHaveBeenCalled()
    expect(installClaude).toHaveBeenCalledWith('managed')
  })
})
