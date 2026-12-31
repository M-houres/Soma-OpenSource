import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { i18next } from '@/i18n'

import { SOMA_DATABASE_SOURCES } from './soma-database-sources.generated'
import { SomaDatabaseAccessAction } from './SomaDatabaseAccessAction'

const sourceById = (id: string) => {
  const source = SOMA_DATABASE_SOURCES.find((candidate) => candidate.id === id)
  if (!source) throw new Error(`Missing source ${id}`)
  return source
}

const render = (
  id: string,
  status: 'connected' | 'not_connected' | 'needs_application' | 'paid' | 'directory_only'
): string =>
  renderToStaticMarkup(
    <SomaDatabaseAccessAction source={sourceById(id)} status={status} language="zh-Hans" />
  )

describe('SomaDatabaseAccessAction', () => {
  beforeEach(async () => {
    await i18next.changeLanguage('zh-Hans')
  })

  afterEach(async () => {
    await i18next.changeLanguage('en')
  })

  it('renders exactly one primary action for each of the 248 sources', () => {
    for (const source of SOMA_DATABASE_SOURCES) {
      const status =
        source.accessPath === 'connector'
          ? 'not_connected'
          : source.accessPath === 'application'
            ? 'needs_application'
            : source.accessPath === 'paid'
              ? 'paid'
              : source.accessPath === 'directory'
                ? 'directory_only'
                : 'not_connected'
      const html = renderToStaticMarkup(
        <SomaDatabaseAccessAction source={source} status={status} language="zh-Hans" />
      )
      expect(
        html.match(new RegExp(`data-testid="database-primary-action-${source.id}"`, 'gu')) ?? [],
        source.id
      ).toHaveLength(1)
      if (source.accessPath !== 'browser' && source.accessPath !== 'connector') {
        expect(html, source.id).not.toMatch(/>打开</u)
      }
    }
  })

  it('renders a connect button for an unconnected Connector source and never the website', () => {
    const html = render('SOMA-DB-0012', 'not_connected')
    expect(html).toContain('连接')
    expect(html).toContain('<button')
    expect(html).not.toContain('https://clinicaltrials.gov/')
  })

  it('renders a direct research action for a connected Connector source', () => {
    const html = render('SOMA-DB-0012', 'connected')
    expect(html).toContain('用于科研')
    expect(html).toContain('作为短标签加入')
    expect(html).toContain('<button')
    expect(html).not.toContain('href="http')
  })

  it('renders browser sources as a real outbound link', () => {
    const html = render('SOMA-DB-0001', 'not_connected')
    expect(html).toContain('href="https://www.cdc.gov/nchs/nhanes/"')
  })

  it('offers a research action for browser, application and paid sources', () => {
    for (const [id, status] of [
      ['SOMA-DB-0001', 'not_connected'],
      ['SOMA-DB-0002', 'needs_application'],
      ['SOMA-DB-0006', 'paid']
    ] as const) {
      const html = renderToStaticMarkup(
        <SomaDatabaseAccessAction
          source={sourceById(id)}
          status={status}
          language="zh-Hans"
          onUseResearch={() => undefined}
        />
      )
      expect(html, id).toContain('用于科研')
    }
  })

  it('renders paid and application sources with their cost wording, not an open label', () => {
    for (const [id, status, label] of [
      ['SOMA-DB-0006', 'paid', '需订阅'],
      ['SOMA-DB-0002', 'needs_application', '去申请']
    ] as const) {
      const html = render(id, status)
      expect(html).toContain(label)
      expect(html).not.toMatch(/在浏览器打开|>打开</u)
    }
  })

  it('renders directory entries with an official link and research action', () => {
    const directory = SOMA_DATABASE_SOURCES.find((source) => source.accessPath === 'directory')
    expect(directory).toBeDefined()
    const html = renderToStaticMarkup(
      <SomaDatabaseAccessAction
        source={directory!}
        status="directory_only"
        language="zh-Hans"
        onUseResearch={() => undefined}
      />
    )
    expect(html).toContain('尚未接入自动取数')
    expect(html).toContain('打开官网')
    expect(html).toContain('用于科研')
    expect(html).toContain('<a ')
    expect(html).toContain('<button')
  })
})
