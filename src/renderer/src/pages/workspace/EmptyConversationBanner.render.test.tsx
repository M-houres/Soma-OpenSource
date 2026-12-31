// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { WEB_EVENT_SURFACE_ATTRIBUTE } from '../../../../shared/web-event-connection'

import {
  EmptyConversationBanner,
  NewConversationIntro,
  NewConversationStart
} from './EmptyConversationBanner'
import { RESEARCH_START_RECOMMENDATIONS } from './research-start-recommendations'

afterEach(() => {
  vi.unstubAllGlobals()
  document.documentElement.removeAttribute(WEB_EVENT_SURFACE_ATTRIBUTE)
})

describe('EmptyConversationBanner', () => {
  it('renders the centered placeholder copy with the decorative Soma gene mark', () => {
    const html = renderToStaticMarkup(<EmptyConversationBanner />)

    expect(html).toContain('data-testid="empty-conversation-banner"')
    expect(html).toContain('New research')
    expect(html).toContain('Attach data or papers, then describe what you want to find out.')
    // The gene mark is decorative; the heading and description carry meaning.
    expect(html).toContain('aria-hidden="true"')
    expect(html).toContain('data-testid="new-research-gene-mark"')
    expect(html).toContain('<h2')
    expect(html).toContain(
      'class="select-none object-contain h-28 w-auto opacity-40 md:h-32 dark:opacity-80"'
    )
    expect(html).toContain('class="text-balance text-lg font-normal text-text-000 md:text-xl"')
    expect(html).toContain('class="text-xs text-text-100"')
  })

  it('renders the session-package entry row when import is available', () => {
    vi.stubGlobal('api', { sessions: { importPackage: vi.fn() } })

    const html = renderToStaticMarkup(
      <EmptyConversationBanner sessionImport={{ projectId: 'project-1', canImport: true }} />
    )

    expect(html).toContain('data-testid="session-package-entry"')
    expect(html).toContain('Import previous research')
    expect(html).toContain('Drag a .science research package onto this page, or choose a file')
    expect(html).toContain('class="mt-0.5 block text-xs text-text-100"')
    expect(html).toContain('aria-label="What is a .science research package?"')
    expect(html).toContain('aria-label="Choose a .science file"')
    expect(html).toContain('accept=".science"')
  })

  it('omits the entry row without import props or when the Project cannot import', () => {
    vi.stubGlobal('api', { sessions: { importPackage: vi.fn() } })

    expect(renderToStaticMarkup(<EmptyConversationBanner />)).not.toContain(
      'data-testid="session-package-entry"'
    )
    expect(
      renderToStaticMarkup(
        <EmptyConversationBanner sessionImport={{ projectId: 'project-1', canImport: false }} />
      )
    ).not.toContain('data-testid="session-package-entry"')
    expect(
      renderToStaticMarkup(
        <EmptyConversationBanner sessionImport={{ projectId: '', canImport: true }} />
      )
    ).not.toContain('data-testid="session-package-entry"')
  })

  it('omits the entry row when desktop package import is unavailable', () => {
    // No window.api.sessions.importPackage bridge.
    expect(
      renderToStaticMarkup(
        <EmptyConversationBanner sessionImport={{ projectId: 'project-1', canImport: true }} />
      )
    ).not.toContain('data-testid="session-package-entry"')

    // Web surface never advertises desktop import.
    vi.stubGlobal('api', { sessions: { importPackage: vi.fn() } })
    document.documentElement.setAttribute(WEB_EVENT_SURFACE_ATTRIBUTE, 'true')
    expect(
      renderToStaticMarkup(
        <EmptyConversationBanner sessionImport={{ projectId: 'project-1', canImport: true }} />
      )
    ).not.toContain('data-testid="session-package-entry"')
  })

  it('renders a prominent brand introduction above the research entry point', () => {
    const html = renderToStaticMarkup(<NewConversationIntro />)

    expect(html).toContain('data-testid="new-conversation-intro"')
    expect(html).toContain('data-testid="new-conversation-intro-icon"')
    expect(html).toContain('h-14')
    expect(html).toContain('Soma</span>')
    expect(html).toContain('aria-hidden="true"')
    expect(html).not.toContain('viewBox="0 0 432 432"')
    expect(html).toContain('Start building your research')
    expect(html).not.toContain('State what you are studying')
    expect(html).toContain('text-center')
    expect(html).toContain('text-[34px]')
    expect(html).toContain('text-[22px]')
    expect(html).toContain('font-semibold')
  })

  it('renders all expert-led research recommendations in a paged compact list', () => {
    const html = renderToStaticMarkup(<NewConversationStart onStartResearch={vi.fn()} />)

    expect(html).toContain('data-testid="research-scenario-rail"')
    expect(html).toContain('Choose Specialist')
    expect(RESEARCH_START_RECOMMENDATIONS).toHaveLength(38)
    expect(html.match(/data-testid="research-recommendation-/g)).toHaveLength(4)
    expect(html).toContain('data-testid="research-recommendation-auto-research-specialist"')
    expect(html).toContain(
      'data-testid="research-recommendation-public-clinical-survey-specialist"'
    )
    expect(html).toContain(
      'data-testid="research-recommendation-evidence-synthesis-meta-analysis-specialist"'
    )
    expect(html).toContain('data-testid="research-start-previous"')
    expect(html).toContain('data-testid="research-start-page"')
    expect(html).toContain('data-testid="research-start-next"')
    expect(html).toContain('1 / 10')
    expect(html).toContain(
      'In NHANES, is sedentary time independently associated with hypertension prevalence'
    )
    expect(html).toContain(
      'Does the association between statin treatment and incident diabetes vary by dose or population?'
    )
    expect(html).not.toContain('Around [your')
    expect(html).toContain('Evidence Synthesis &amp; Meta-analysis Specialist')
    expect(html).not.toContain('text-red-400')
    expect(html).not.toContain('Evidence synthesis &amp; literature research')
    expect(html).not.toContain('Show all')
    expect(html).not.toContain('Start with a research question.')
    expect(html).not.toContain('data-recommended')
  })
})
