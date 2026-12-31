// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createInitialSettingsState, useSettingsStore } from '@/stores/settings-store'
import { openSomaConnectorDetail } from '@/pages/soma/soma-resource-search-intent'
import { ConnectorAuthToast } from './ConnectorAuthToast'

vi.mock('@/pages/soma/soma-resource-search-intent', () => ({
  openSomaConnectorDetail: vi.fn()
}))

describe('ConnectorAuthToast', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    useSettingsStore.setState({
      ...createInitialSettingsState(),
      connectorAuthNotice: { id: 'oauth-mcp', displayName: 'OAuth MCP' },
      loadConnectors: vi.fn().mockResolvedValue(undefined),
      dismissConnectorAuthNotice: vi.fn()
    })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  it('loads the runtime projection and opens the Connector in Research data', async () => {
    await act(async () => root.render(<ConnectorAuthToast />))

    expect(useSettingsStore.getState().loadConnectors).toHaveBeenCalledOnce()
    expect(container.textContent).toContain('OAuth MCP needs sign-in')
    const open = [...container.querySelectorAll('button')].find(
      (button) => button.textContent === 'Open research data'
    )
    act(() => open?.click())

    expect(useSettingsStore.getState().dismissConnectorAuthNotice).toHaveBeenCalledOnce()
    expect(openSomaConnectorDetail).toHaveBeenCalledWith('oauth-mcp')
  })
})
