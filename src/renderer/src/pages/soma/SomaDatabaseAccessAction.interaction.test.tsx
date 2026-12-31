// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { i18next } from '@/i18n'

import { SOMA_DATABASE_SOURCES } from './soma-database-sources.generated'
import { SomaDatabaseAccessAction } from './SomaDatabaseAccessAction'
import { resetSomaNavigationForTests, useSomaNavigationStore } from './soma-navigation-store'

const sourceById = (id: string) => {
  const source = SOMA_DATABASE_SOURCES.find((candidate) => candidate.id === id)
  if (!source) throw new Error(`Missing source ${id}`)
  return source
}

let container: HTMLDivElement
let root: Root

beforeEach(async () => {
  await i18next.changeLanguage('zh-Hans')
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  resetSomaNavigationForTests()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  document.body.innerHTML = ''
  window.localStorage.clear()
  await i18next.changeLanguage('en')
})

describe('SomaDatabaseAccessAction interactions', () => {
  it('sends an unconnected Connector source to the real Connectors page', async () => {
    useSomaNavigationStore.getState().setPage('skills')
    await act(async () =>
      root.render(
        <SomaDatabaseAccessAction
          source={sourceById('SOMA-DB-0012')}
          status="not_connected"
          language="zh-Hans"
        />
      )
    )
    await act(async () => container.querySelector<HTMLButtonElement>('button')?.click())
    expect(useSomaNavigationStore.getState().page).toBe('connectors')
  })

  it('starts research from a connected Connector source', async () => {
    const onUseResearch = vi.fn()
    await act(async () =>
      root.render(
        <SomaDatabaseAccessAction
          source={sourceById('SOMA-DB-0012')}
          status="connected"
          language="zh-Hans"
          onUseResearch={onUseResearch}
        />
      )
    )
    const action = container.querySelector<HTMLButtonElement>(
      '[data-testid="database-primary-action-SOMA-DB-0012"]'
    )
    await act(async () => action?.click())
    expect(onUseResearch).toHaveBeenCalledOnce()
  })

  it('offers direct research alongside a browser source', async () => {
    const onUseResearch = vi.fn()
    await act(async () =>
      root.render(
        <SomaDatabaseAccessAction
          source={sourceById('SOMA-DB-0001')}
          status="not_connected"
          language="zh-Hans"
          onUseResearch={onUseResearch}
        />
      )
    )
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('[data-testid="database-use-in-research-SOMA-DB-0001"]')
        ?.click()
    )
    expect(onUseResearch).toHaveBeenCalledOnce()
  })
})
