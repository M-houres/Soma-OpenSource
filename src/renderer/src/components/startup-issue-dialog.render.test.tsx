// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { APP } from '../../../shared/app-config'
import { StartupIssueDialog } from './startup-issue-dialog'
import { saveRuntimeDiagnostics } from './save-runtime-diagnostics'

vi.mock('./save-runtime-diagnostics', () => ({ saveRuntimeDiagnostics: vi.fn() }))

const error = {
  code: 'database_migration_failed',
  message: 'Soma could not update its database.',
  retryable: true,
  diagnostics: 'Error: boom'
}

afterEach(cleanup)

describe('StartupIssueDialog', () => {
  it('keeps diagnostics local and routes support to Soma', () => {
    render(<StartupIssueDialog error={error} onClose={vi.fn()} />)

    expect(screen.getByRole('heading', { name: 'Save diagnostics' })).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/GitHub/i)
    expect(
      screen.getByRole('link', { name: 'Open the Soma help center' }).getAttribute('href')
    ).toBe(APP.links.docs)
  })

  it('saves the reviewed diagnostic text without opening an external report', () => {
    render(<StartupIssueDialog error={error} onClose={vi.fn()} />)

    const details = screen.getByRole('textbox', { name: 'Error details' })
    fireEvent.change(details, { target: { value: 'Error: reviewed' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save diagnostics' }))

    expect(saveRuntimeDiagnostics).toHaveBeenCalledWith('Error: reviewed')
    expect(screen.getByRole('status').textContent).toBe('Saved')
    expect(document.body.textContent).not.toMatch(/GitHub/i)
  })
})
