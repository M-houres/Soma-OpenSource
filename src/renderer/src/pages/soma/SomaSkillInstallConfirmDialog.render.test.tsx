// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { initI18n } from '@/i18n'

import { SomaSkillInstallConfirmDialog } from './SomaSkillInstallConfirmDialog'

let container: HTMLDivElement
let root: Root

describe('SomaSkillInstallConfirmDialog', () => {
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    initI18n('en')
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    document.body.innerHTML = ''
  })

  it('warns before installing the available subset of an incomplete package', async () => {
    const onConfirm = vi.fn()
    await act(async () =>
      root.render(
        <SomaSkillInstallConfirmDialog
          request={{
            name: 'Demo package',
            source: 'package',
            count: 3,
            packageSkillCount: 5,
            missingSkillCount: 1
          }}
          onCancel={vi.fn()}
          onConfirm={onConfirm}
        />
      )
    )

    const dialog = document.body.querySelector('[data-testid="soma-skill-install-confirm"]')
    expect(dialog).not.toBeNull()
    expect(dialog?.textContent).toContain('Some Skills are missing from this package')
    expect(dialog?.textContent).toContain(
      '1 of 5 Skills are unavailable in this version. Only the other 3 will be installed.'
    )
    const confirm = document.body.querySelector<HTMLButtonElement>(
      '[data-testid="skill-install-confirm"]'
    )
    expect(confirm?.textContent).toContain('Install available Skills')
    await act(async () => confirm?.click())
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })
})
