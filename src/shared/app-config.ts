// Single source of truth for project identity and external links. Shared by the main process
// (GitHub star-count fetch) and the renderer (every entry-point link). Keep this UI-free — no
// icons, no JSX — so both processes can import it and any screen reuses the same values.

import type { Locale } from './locale'

const GITHUB_OWNER = 'M-houres'
const GITHUB_REPO = 'Soma'
const GITHUB_REPO_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}`
// Runtime assets remain on the upstream mirror until the Soma asset mirror is populated.
const CDN_BASE_URL = 'https://statics.aipoch.com/open-science'
// Analysis runtime packs are large and change independently of the app. Serve them from the
// Soma origin so a missing upstream object cannot block R or alternate Python versions.
const RUNTIME_CDN_BASE_URL = 'https://soma.restin.top/open-science'
const UPDATE_BASE_URL = 'https://soma.restin.top/app'
const HEALTH_EVENT_URL = 'https://soma.restin.top/v1/desktop/health-events'
const SUPPORT_EMAIL = '1036395054@qq.com'
const REPORT_AI_CONTENT_URL = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
  'Soma AI-generated content report'
)}`

export const APP = {
  name: 'Soma',
  githubOwner: GITHUB_OWNER,
  githubRepo: GITHUB_REPO,
  cdnBaseUrl: CDN_BASE_URL,
  runtimeCdnBaseUrl: RUNTIME_CDN_BASE_URL,
  links: {
    website: 'https://soma.restin.top/',
    docs: 'https://soma.restin.top/docs.html',
    installGuide: 'https://soma.restin.top/docs-install.html',
    githubRepo: GITHUB_REPO_URL,
    githubReleases: `${GITHUB_REPO_URL}/releases`,
    supportEmail: SUPPORT_EMAIL,
    reportAiContent: REPORT_AI_CONTENT_URL,
    githubApi: `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}`,
    githubIssues: `${GITHUB_REPO_URL}/issues`,
    githubFeedback: `${GITHUB_REPO_URL}/issues/new?template=feature_request.yml`
  },
  copyright: '© 2026 Soma',
  update: {
    manifestUrl: `${UPDATE_BASE_URL}/stable/release-manifest.json`,
    // The standalone download page was removed; the homepage always carries the current
    // installer button and stays reachable when an in-place update fails.
    downloadPage: 'https://soma.restin.top/'
  },
  health: {
    // Anonymous startup/update receipts only. See diagnostics/desktop-health-reporter.ts for the
    // exact allowlist; no account, message, path, hostname or IP is sent.
    eventUrl: HEALTH_EVENT_URL
  }
} as const

// The documentation site uses the same locale identifiers as the app. English lives at the root;
// translated homepages use a locale subdirectory. Callers supply the already-resolved app locale.
// The static Soma site handles language switching client-side, so every locale shares one URL.
export const getDocumentationUrl = (locale: Locale): string => {
  void locale
  return APP.links.docs
}
