// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { initI18n } from '@/i18n'

import { SomaNewUserGuideDialog } from './SomaNewUserGuideDialog'

let container: HTMLDivElement
let root: Root

const render = async (docsUrl?: string): Promise<void> => {
  await act(async () =>
    root.render(<SomaNewUserGuideDialog open onOpenChange={() => undefined} docsUrl={docsUrl} />)
  )
}

describe('SomaNewUserGuideDialog', () => {
  beforeEach(() => {
    initI18n('zh-Hans')
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('shows the four research workflow steps and the configured documentation link', async () => {
    await render('https://docs.soma.example/guide')

    expect(document.body.textContent).toContain('新手指南')
    expect(document.body.textContent).toContain('1. 描述科研目标')
    expect(document.body.textContent).toContain('2. 添加技能与参考资料')
    expect(document.body.textContent).toContain('3. 检查运行过程与产物')
    expect(document.body.textContent).toContain('4. 数据保留在本机')
    const docs = [...document.querySelectorAll<HTMLAnchorElement>('a')].find(
      (candidate) => candidate.textContent === '打开使用文档'
    )
    expect(docs?.href).toBe('https://docs.soma.example/guide')
  })

  it('omits the documentation action when no URL is configured', async () => {
    await render()

    expect(document.body.textContent).toContain('新手指南')
    expect(document.body.textContent).not.toContain('打开使用文档')
  })
})
