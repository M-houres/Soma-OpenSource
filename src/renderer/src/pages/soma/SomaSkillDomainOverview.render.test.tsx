// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { i18next } from '@/i18n'

import { SomaSkillDomainOverview } from './SomaSkillDomainOverview'
import type { SomaSkillGroupDefinition, SomaSkillNavigationEntry } from './soma-skill-group-catalog'

const group = (skillIds: readonly string[]): SomaSkillGroupDefinition => ({
  id: 'genomics',
  name: '基因组学',
  description: 'Genomics',
  category: '测序与组学',
  count: skillIds.length,
  local: 0,
  cloud: skillIds.length,
  preinstalled: 0,
  skillIds
})

const preinstalled: SomaSkillNavigationEntry = {
  ...group([]),
  id: 'preinstalled',
  name: '核心预装',
  type: 'filter'
}

let container: HTMLDivElement
let root: Root

const render = (
  groupDefinition: SomaSkillGroupDefinition,
  installedSkillIds: readonly string[],
  installableSkillIds: readonly string[],
  unavailableSkillIds: readonly string[] = []
): void => {
  act(() =>
    root.render(
      <SomaSkillDomainOverview
        groups={[groupDefinition]}
        preinstalled={preinstalled}
        installedSkillIds={installedSkillIds}
        installableSkillIds={installableSkillIds}
        unavailableSkillIds={unavailableSkillIds}
        onOpenGroup={() => undefined}
        onOpenPreinstalled={() => undefined}
        onInstallGroup={() => undefined}
      />
    )
  )
}

beforeEach(async () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  await i18next.changeLanguage('zh-Hans')
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe('SomaSkillDomainOverview', () => {
  it('shows Installed once every installable Skill is installed', () => {
    render(group(['a']), ['a'], ['a'])

    expect(container.querySelector('[data-testid="skill-group-installed-genomics"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="skill-group-install-genomics"]')).toBeNull()
  })

  it('does not report installed when a member is absent from every catalog', () => {
    render(group(['a', 'missing']), ['a'], ['a'])

    expect(container.querySelector('[data-testid="skill-group-installed-genomics"]')).toBeNull()
    expect(container.querySelector('[data-testid="skill-group-install-genomics"]')).toBeNull()
    expect(
      container.querySelector('[data-testid="skill-group-unavailable-genomics"]')?.textContent
    ).toContain('1')
  })

  it('keeps the Install action while an installable Skill is missing', () => {
    render(group(['a', 'b']), [], ['a', 'b'])

    expect(container.querySelector('[data-testid="skill-group-installed-genomics"]')).toBeNull()
    expect(container.querySelector('[data-testid="skill-group-install-genomics"]')).not.toBeNull()
    expect(container.textContent).not.toContain('0/2 installed')
  })

  it('does not report a package as installed while a published Skill is unavailable', () => {
    render(group(['a', 'b']), ['a'], ['a'], ['b'])

    expect(container.querySelector('[data-testid="skill-group-installed-genomics"]')).toBeNull()
    expect(container.querySelector('[data-testid="skill-group-install-genomics"]')).toBeNull()
    expect(
      container.querySelector('[data-testid="skill-group-unavailable-genomics"]')?.textContent
    ).toContain('1')
  })
})
