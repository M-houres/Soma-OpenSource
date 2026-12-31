// @vitest-environment jsdom
import { act } from 'react'
import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import { WorkspaceAssistantTurnCompletion } from './WorkspaceMessageItem'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const createMessage = (): Parameters<typeof WorkspaceAssistantTurnCompletion>[0]['message'] => ({
  id: 'agent-message',
  role: 'agent' as const,
  content: 'Done',
  status: 'complete' as const,
  eventIds: [],
  createdAt: 1710000125000,
  updatedAt: 1710000125000,
  completedAt: 1710000125000,
  turnUsage: { inputTokens: 12, cacheTokens: 3, outputTokens: 4, turnCount: 2 }
})

const renderFooter = (backendId = 'claude-code:builtin-soma-managed'): ReturnType<typeof render> =>
  render(
    <TooltipProvider>
      <WorkspaceAssistantTurnCompletion
        message={createMessage()}
        turnStartedAt={1710000000000}
        runtimeIdentity={{ backendId }}
      />
    </TooltipProvider>
  )

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  Reflect.deleteProperty(window, 'api')
})

// Per-response point counters were removed from the transcript: the merchant wallet stays the
// single place where charges are visible, and the footer no longer issues a wallet read per turn.
it('does not render a per-turn point counter for managed turns', async () => {
  const getWallet = vi.fn().mockResolvedValue({ usage: [], ledger: [] })
  Object.defineProperty(window, 'api', {
    configurable: true,
    value: { somaCommerce: { getWallet } }
  })

  const view = renderFooter()
  await act(async () => {
    await Promise.resolve()
  })

  expect(view.container.querySelector('[data-slot="managed-turn-points"]')).toBeNull()
  expect(getWallet).not.toHaveBeenCalled()
})

it('does not render a per-turn point counter for non-managed turns', async () => {
  const getWallet = vi.fn()
  Object.defineProperty(window, 'api', {
    configurable: true,
    value: { somaCommerce: { getWallet } }
  })

  const view = renderFooter('claude-code:custom-provider')
  await act(async () => {
    await Promise.resolve()
  })

  expect(view.container.querySelector('[data-slot="managed-turn-points"]')).toBeNull()
  expect(getWallet).not.toHaveBeenCalled()
})
