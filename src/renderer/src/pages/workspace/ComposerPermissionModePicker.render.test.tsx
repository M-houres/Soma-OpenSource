// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { ComposerPermissionModePicker } from './ComposerPermissionModePicker'

describe('ComposerPermissionModePicker', () => {
  it('shows the active permission profile instead of a generic label', () => {
    const ask = renderToStaticMarkup(
      <ComposerPermissionModePicker profile="ask" onChange={() => undefined} />
    )
    const auto = renderToStaticMarkup(
      <ComposerPermissionModePicker profile="auto" onChange={() => undefined} />
    )
    const full = renderToStaticMarkup(
      <ComposerPermissionModePicker profile="full" onChange={() => undefined} />
    )

    expect(ask).toContain('Permission')
    expect(ask).toContain('Permission: Ask for approval')
    expect(auto).toContain('Permission: Auto-approve edits')
    expect(full).toContain('Permission: Full access')
  })
})
