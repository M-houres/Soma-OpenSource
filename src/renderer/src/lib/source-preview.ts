import { parseHttpsSourceUrl } from '../../../shared/source-preview'
import {
  activePreviewScope,
  type PreviewScope,
  type PreviewSourceItem
} from '../stores/preview-workbench-store'
import { useSessionStore } from '../stores/session-store'

type SourcePreviewInput = {
  href: string
  title?: string
  scope?: PreviewScope
}

const createSourcePreviewItem = ({
  href,
  title,
  scope = activePreviewScope(useSessionStore.getState().selectedSessionId)
}: SourcePreviewInput): PreviewSourceItem | undefined => {
  const url = parseHttpsSourceUrl(href)
  if (!url) return undefined

  const sourceTitle = title?.trim() || url.hostname
  return {
    id: `source:${url.href}`,
    sessionId: '__sources__',
    scope,
    title: sourceTitle,
    type: 'source',
    url: url.href
  }
}

export { createSourcePreviewItem }
