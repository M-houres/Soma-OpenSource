// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/product-mode', () => ({ SOMA_MANAGED_MODELS_ONLY: true }))

import { useSettingsStore } from '@/stores/settings-store'
import { AgentStep } from './AgentStep'
import { environment, resetOnboardingStores, stubWindowApi } from './onboarding-test-utils'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root

const frameworks = [
  { id: 'claude-code' as const, displayName: 'Claude Code', supportsSkills: true },
  { id: 'opencode' as const, displayName: 'OpenCode', supportsSkills: true },
  { id: 'codex' as const, displayName: 'Codex', supportsSkills: true },
  { id: 'codebuddy' as const, displayName: 'CodeBuddy', supportsSkills: false }
]

beforeEach(() => {
  resetOnboardingStores()
  stubWindowApi()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  document.body.innerHTML = ''
  delete (window as unknown as { api?: unknown }).api
})

describe('AgentStep customer surface', () => {
  it('presents only the Soma agent state during first-run setup', async () => {
    useSettingsStore.setState({
      agentFrameworkId: 'claude-code',
      agentFrameworks: frameworks,
      claude: { resolvedPath: '/private/runtime/claude', version: '2.1.118' },
      preflight: {
        claudeReady: true,
        opencodeReady: false,
        codexReady: false,
        codebuddyReady: false,
        agentFrameworkId: 'claude-code',
        agentReady: true,
        activeProviderReady: false
      },
      environmentCheck: environment(true)
    })

    await act(async () => {
      root.render(<AgentStep onBack={vi.fn()} onContinue={vi.fn()} />)
    })

    const panel = container.querySelector('section[aria-label="Prepare Soma agent"]')
    expect(panel?.querySelector('h2')?.textContent).toBe('Prepare Soma agent')
    expect(panel?.textContent).toContain(
      'Soma prepares your agent automatically and keeps it ready to use.'
    )
    expect(container.querySelector('[data-testid="soma-agent"]')).not.toBeNull()
    expect(container.textContent).toContain('Soma Agent')
    expect(container.textContent).toContain('Soma uses this agent to run your tasks.')
    expect(container.textContent).not.toContain('Claude Code')
    expect(container.textContent).not.toContain('OpenCode')
    expect(container.textContent).not.toContain('Codex')
    expect(container.textContent).not.toContain('CodeBuddy')
    expect(container.textContent).not.toContain('research engine')
    expect(container.textContent).not.toContain('Re-detect')
    expect(container.textContent).not.toContain('Advanced')
    expect(container.textContent).not.toContain('Agent runtime')
    expect(container.textContent).not.toContain('Show log')
    expect(container.textContent).not.toContain('Install log')
    expect(container.textContent).not.toContain('Uninstall')
    expect(container.textContent).not.toContain('/private/runtime/claude')
    expect(container.textContent).not.toContain('v2.1.118')
  })
})
