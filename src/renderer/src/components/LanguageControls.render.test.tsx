// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { i18next } from '@/i18n'
import { useLocaleStore } from '@/stores/locale-store'
import { clickRadixMenuItem, openRadixMenu } from '@/pages/settings/test-utils'
import { LanguageSelect } from './LanguageControls'

if (!Element.prototype.hasPointerCapture) {
  Element.prototype.hasPointerCapture = (): boolean => false
  Element.prototype.setPointerCapture = (): void => undefined
  Element.prototype.releasePointerCapture = (): void => undefined
}
if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = (): void => undefined
}

let container: HTMLDivElement
let root: Root

const render = (element: React.JSX.Element): void => {
  act(() => {
    root.render(element)
  })
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  localStorage.clear()
  useLocaleStore.setState({ preference: 'system', locale: 'en' })
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
  localStorage.clear()
  useLocaleStore.setState({ preference: 'system', locale: 'en' })
  act(() => {
    void i18next.changeLanguage('en')
  })
})

describe('LanguageSelect', () => {
  it('lists System plus the two supported locales, each written in its own language', () => {
    render(<LanguageSelect />)
    openRadixMenu(container.querySelector('button'))

    const options = Array.from(document.querySelectorAll('[role="option"]')).map(
      (option) => option.textContent
    )

    // Language names are never translated — a reader stranded in the wrong language must still be
    // able to recognize their own.
    expect(options).toEqual(['System', 'English', '简体中文'])
  })

  it('switches to Simplified Chinese and persists the choice', () => {
    render(<LanguageSelect />)
    openRadixMenu(container.querySelector('button'))

    const simplified = Array.from(document.querySelectorAll('[role="option"]')).find((option) =>
      option.textContent?.includes('简体中文')
    )
    clickRadixMenuItem(simplified as HTMLElement)

    expect(useLocaleStore.getState().preference).toBe('zh-Hans')
    expect(useLocaleStore.getState().locale).toBe('zh-Hans')
    expect(i18next.language).toBe('zh-Hans')
    expect(document.documentElement.lang).toBe('zh-Hans')
    expect(localStorage.getItem('open-science-language')).toBe('zh-Hans')
  })

  it('renders its own label in the newly selected language', () => {
    render(<LanguageSelect />)
    expect(container.querySelector('button')?.getAttribute('aria-label')).toBe('Interface language')

    act(() => {
      useLocaleStore.getState().setPreference('zh-Hans')
    })

    expect(container.querySelector('button')?.getAttribute('aria-label')).toBe('界面语言')
  })
})
