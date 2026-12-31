// @vitest-environment jsdom

import { StrictMode } from 'react'

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { i18next } from '@/i18n'
import { APP } from '../../../shared/app-config'
import type { DatabaseStartupState } from '../../../shared/database-startup'
import { DatabaseStartupGate } from './database-startup-gate'

describe('DatabaseStartupGate', () => {
  let publish: (state: DatabaseStartupState) => void
  const getState = vi.fn<() => Promise<DatabaseStartupState>>()
  const retry = vi.fn<() => Promise<DatabaseStartupState>>()
  const recoverForeignDatabase = vi.fn<() => Promise<DatabaseStartupState>>()
  const quit = vi.fn<() => Promise<void>>()
  const openFile = vi.fn<() => Promise<{ opened: boolean }>>()

  afterEach(async () => {
    cleanup()
    vi.restoreAllMocks()
    vi.useRealTimers()
    await i18next.changeLanguage('en')
  })

  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    getState.mockReset().mockResolvedValue({ phase: 'checking' })
    retry.mockReset()
    recoverForeignDatabase.mockReset()
    quit.mockReset().mockResolvedValue()
    openFile.mockReset().mockResolvedValue({ opened: true })
    window.api = {
      databaseStartup: {
        getState,
        retry,
        recoverForeignDatabase,
        quit,
        onStateChanged: (listener: (state: DatabaseStartupState) => void) => {
          publish = listener
          return () => undefined
        }
      },
      logs: { openFile }
    } as unknown as Window['api']
  })

  it('keeps the ready application mounted after a delayed retry snapshot', async () => {
    let resolveRetry!: (state: DatabaseStartupState) => void
    retry.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRetry = resolve
        })
    )
    await act(async () => {
      render(
        <DatabaseStartupGate>
          <div>Business application</div>
        </DatabaseStartupGate>
      )
    })
    act(() =>
      publish({
        phase: 'blocked',
        error: {
          code: 'database_open_failed',
          message: 'Soma could not open its database.',
          retryable: true
        }
      })
    )
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    act(() => publish({ phase: 'ready' }))
    const application = screen.getByText('Business application')
    await act(async () => resolveRetry({ phase: 'starting' }))
    expect(screen.queryByText('Business application')).toBe(application)
    expect(screen.queryByText('Starting Soma…')).toBeNull()
  })

  it.each(['ready', 'blocked'] as const)(
    'keeps a newer %s event when retry rejects',
    async (phase) => {
      let rejectRetry!: (error: Error) => void
      retry.mockImplementation(
        () =>
          new Promise((_resolve, reject) => {
            rejectRetry = reject
          })
      )
      await act(async () => {
        render(
          <DatabaseStartupGate>
            <div>Business application</div>
          </DatabaseStartupGate>
        )
      })
      const blocked: DatabaseStartupState = {
        phase: 'blocked',
        error: {
          code: 'database_open_failed',
          message: 'Soma could not open its database.',
          retryable: true
        }
      }
      act(() => publish(blocked))
      fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
      act(() => publish(phase === 'ready' ? { phase } : blocked))
      await act(async () => rejectRetry(new Error('late failure')))
      expect(screen.queryByText('Soma could not finish checking its database.')).toBeNull()
      expect(
        screen.getByText(phase === 'ready' ? 'Business application' : blocked.error.message)
      ).toBeTruthy()
    }
  )

  it('keeps a newer blocked event when a retry returns an older starting state', async () => {
    let resolveRetry!: (state: DatabaseStartupState) => void
    retry.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRetry = resolve
        })
    )
    await act(async () => {
      render(
        <DatabaseStartupGate>
          <div>Business application</div>
        </DatabaseStartupGate>
      )
    })
    act(() =>
      publish({
        phase: 'blocked',
        error: {
          code: 'database_open_failed',
          message: 'Soma could not open its database.',
          retryable: true
        }
      })
    )
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    act(() =>
      publish({
        phase: 'blocked',
        error: {
          code: 'database_newer_than_app',
          message: 'A newer app is required.',
          retryable: false
        }
      })
    )
    await act(async () => resolveRetry({ phase: 'starting' }))
    expect(screen.getByText('A newer app is required.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull()
  })

  it('accepts a retry snapshot before ready and ignores events after unmount', async () => {
    let resolveRetry!: (state: DatabaseStartupState) => void
    retry.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRetry = resolve
        })
    )
    const view = render(
      <DatabaseStartupGate>
        <div>Business application</div>
      </DatabaseStartupGate>
    )
    act(() =>
      publish({
        phase: 'blocked',
        error: {
          code: 'database_open_failed',
          message: 'Soma could not open its database.',
          retryable: true
        }
      })
    )
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await act(async () => resolveRetry({ phase: 'starting' }))
    expect(screen.getByText('Starting Soma…')).toBeTruthy()
    act(() => publish({ phase: 'ready' }))
    expect(screen.getByText('Business application')).toBeTruthy()
    view.unmount()
    act(() => publish({ phase: 'starting' }))
    expect(screen.queryByText('Starting Soma…')).toBeNull()
  })

  it('ignores a retry from an unmounted StrictMode gate after a new gate is ready', async () => {
    let resolveRetry!: (state: DatabaseStartupState) => void
    retry.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRetry = resolve
        })
    )
    const view = render(
      <StrictMode>
        <DatabaseStartupGate>
          <div>Old application</div>
        </DatabaseStartupGate>
      </StrictMode>
    )
    act(() =>
      publish({
        phase: 'blocked',
        error: {
          code: 'database_open_failed',
          message: 'Soma could not open its database.',
          retryable: true
        }
      })
    )
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    view.unmount()
    getState.mockResolvedValue({ phase: 'ready' })
    await act(async () => {
      render(
        <StrictMode>
          <DatabaseStartupGate>
            <div>New application</div>
          </DatabaseStartupGate>
        </StrictMode>
      )
    })
    const application = screen.getByText('New application')
    await act(async () => resolveRetry({ phase: 'starting' }))
    expect(screen.getByText('New application')).toBe(application)
    expect(screen.queryByText('Starting Soma…')).toBeNull()
  })

  it('shows only the branded loader during normal startup and migration', () => {
    render(
      <DatabaseStartupGate>
        <div>Business application</div>
      </DatabaseStartupGate>
    )

    const startupLoader = screen.getByTestId('open-science-logo-loader')
    const startupStatus = screen.getByRole('status')
    expect(startupStatus.textContent).toBe('Starting Soma…')
    expect(startupStatus.className).toContain('sr-only')
    expect(startupStatus.closest('main')?.className).toContain('min-h-svh')
    expect(startupStatus.closest('main')?.className).toContain('text-foreground')
    expect(screen.queryByText('Checking database…')).toBeNull()
    expect(screen.queryByRole('list', { name: 'Startup progress' })).toBeNull()

    act(() => publish({ phase: 'migrating', migrationId: '0002_example' }))

    expect(screen.queryByText('Updating database…')).toBeNull()
    expect(screen.queryByText('Updating your data')).toBeNull()
    expect(screen.queryByText('Keep Soma open while this finishes.')).toBeNull()
    expect(screen.getByTestId('open-science-logo-loader')).toBe(startupLoader)

    act(() => publish({ phase: 'starting' }))

    expect(screen.queryByText('Starting the research service')).toBeNull()
    expect(screen.queryByText(/Elapsed:/u)).toBeNull()
    expect(screen.getByTestId('open-science-logo-loader')).toBe(startupLoader)
  })

  it('reveals only recovery actions when startup remains pending for a minute', async () => {
    vi.useFakeTimers()
    render(
      <DatabaseStartupGate>
        <div>Business application</div>
      </DatabaseStartupGate>
    )

    await act(async () => {
      vi.advanceTimersByTime(59_999)
    })
    expect(screen.queryByText('Soma is taking longer than expected')).toBeNull()

    await act(async () => {
      vi.advanceTimersByTime(1)
    })
    expect(screen.getByText('Soma is taking longer than expected')).toBeTruthy()
    expect(screen.queryByText(/Elapsed:/u)).toBeNull()
    expect(screen.queryByRole('list', { name: 'Startup progress' })).toBeNull()
    expect(screen.queryByText('Business application')).toBeNull()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Open logs' }))
    })
    expect(openFile).toHaveBeenCalledOnce()
    expect(screen.queryByRole('alert')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Quit' }))
    expect(quit).toHaveBeenCalledOnce()
  })

  it('shows the diagnostics fallback when startup logs cannot open', async () => {
    vi.useFakeTimers()
    openFile.mockResolvedValue({ opened: false })
    render(
      <DatabaseStartupGate>
        <div>Business application</div>
      </DatabaseStartupGate>
    )

    await act(async () => {
      vi.advanceTimersByTime(60_000)
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Open logs' }))
    })

    expect(
      screen.getByText(
        "Soma couldn't open the log file. After startup, use Settings → General → Diagnostics."
      )
    ).toBeTruthy()
  })

  it('does not offer an unsafe quit while a database migration owns the data directory', async () => {
    vi.useFakeTimers()
    render(
      <DatabaseStartupGate>
        <div>Business application</div>
      </DatabaseStartupGate>
    )

    act(() => publish({ phase: 'migrating', migrationId: '0002_example' }))
    await act(async () => {
      vi.advanceTimersByTime(60_000)
    })

    expect(screen.getByText('Soma is taking longer than expected')).toBeTruthy()
    expect(screen.getByText('Keep Soma open while this finishes.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Open logs' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Quit' })).toBeNull()
  })

  it('turns an indefinitely pending startup into a retryable failure', async () => {
    vi.useFakeTimers()
    render(
      <DatabaseStartupGate>
        <div>Business application</div>
      </DatabaseStartupGate>
    )

    await act(async () => {
      vi.advanceTimersByTime(120_001)
    })

    expect(screen.getByText("Soma couldn't start")).toBeTruthy()
    expect(screen.getByText('Soma could not finish checking its database.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy()
    expect(screen.queryByText('Business application')).toBeNull()
  })

  it('keeps the application unmounted until the database and runtime are ready', async () => {
    render(
      <DatabaseStartupGate>
        <div>Business application</div>
      </DatabaseStartupGate>
    )

    expect(screen.getByTestId('open-science-logo-loader')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toBe('Starting Soma…')
    expect(screen.queryByText('Checking database…')).toBeNull()
    expect(screen.queryByText('Business application')).toBeNull()

    act(() =>
      publish({
        phase: 'blocked',
        error: {
          code: 'database_newer_than_app',
          message: 'This database was updated by a newer version of Soma.',
          migrationId: '0002_future_schema',
          retryable: false
        }
      })
    )
    expect(screen.getByText("Soma couldn't start")).toBeTruthy()
    expect(screen.getByText(/database_newer_than_app/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull()

    act(() => publish({ phase: 'ready' }))
    expect(screen.getByText('Business application')).toBeTruthy()
  })

  it('mounts the application immediately on the Web surface', () => {
    window.api = {} as Window['api']

    render(
      <DatabaseStartupGate>
        <div>Business application</div>
      </DatabaseStartupGate>
    )

    expect(screen.getByText('Business application')).toBeTruthy()
    expect(screen.queryByText('Checking database…')).toBeNull()
  })

  it('surfaces a retryable block when the startup state IPC rejects', async () => {
    getState.mockRejectedValue(new Error('No handler registered for database-startup:get-state'))

    render(
      <DatabaseStartupGate>
        <div>Business application</div>
      </DatabaseStartupGate>
    )

    await waitFor(() => {
      expect(screen.getByText("Soma couldn't start")).toBeTruthy()
    })
    expect(screen.getByText('Soma could not finish checking its database.')).toBeTruthy()
    expect(screen.getByText(/database_startup_unavailable/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Quit' })).toBeTruthy()
    expect(screen.queryByText('Business application')).toBeNull()
  })

  it('keeps a live startup event when the catch-up read later rejects', async () => {
    let rejectGetState: ((error: Error) => void) | undefined
    getState.mockImplementation(
      () =>
        new Promise<DatabaseStartupState>((_resolve, reject) => {
          rejectGetState = reject
        })
    )

    render(
      <DatabaseStartupGate>
        <div>Business application</div>
      </DatabaseStartupGate>
    )
    act(() => publish({ phase: 'ready' }))
    await act(async () => {
      rejectGetState?.(new Error('No handler registered for database-startup:get-state'))
    })

    expect(screen.getByText('Business application')).toBeTruthy()
    expect(screen.queryByText("Soma couldn't start")).toBeNull()
  })

  it('restores retry after a retry IPC rejection', async () => {
    retry.mockImplementation(async () => {
      publish({ phase: 'checking' })
      throw new Error('No handler registered for database-startup:retry')
    })
    render(
      <DatabaseStartupGate>
        <div>Business application</div>
      </DatabaseStartupGate>
    )
    act(() =>
      publish({
        phase: 'blocked',
        error: {
          code: 'database_open_failed',
          message: 'Soma could not open its database.',
          retryable: true
        }
      })
    )

    await act(async () => screen.getByRole('button', { name: 'Retry' }).click())

    expect(screen.getByText("Soma couldn't start")).toBeTruthy()
    expect(screen.getByText('Soma could not finish checking its database.')).toBeTruthy()
    expect(screen.getByText(/database_startup_unavailable/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy()
    expect(screen.queryByText('Checking database…')).toBeNull()
    expect(screen.queryByText('Business application')).toBeNull()
  })

  it('keeps a ready application mounted when the locale changes', async () => {
    getState.mockResolvedValue({ phase: 'ready' })

    render(
      <DatabaseStartupGate>
        <div>Business application</div>
      </DatabaseStartupGate>
    )

    await waitFor(() => {
      expect(screen.getByText('Business application')).toBeTruthy()
    })

    getState.mockRejectedValue(new Error('No handler registered for database-startup:get-state'))
    await act(async () => {
      await i18next.changeLanguage('zh-Hans')
    })

    expect(screen.getByText('Business application')).toBeTruthy()
    expect(screen.queryByText("Soma couldn't start")).toBeNull()
    expect(getState).toHaveBeenCalledOnce()
  })

  it('translates the unavailable startup copy when the locale changes', async () => {
    getState.mockRejectedValue(new Error('No handler registered for database-startup:get-state'))

    render(
      <DatabaseStartupGate>
        <div>Business application</div>
      </DatabaseStartupGate>
    )

    await waitFor(() => {
      expect(screen.getByText('Soma could not finish checking its database.')).toBeTruthy()
    })

    await act(async () => {
      await i18next.changeLanguage('zh-Hans')
    })

    expect(screen.getByText('Soma 无法完成数据库检查。')).toBeTruthy()
    expect(screen.getByRole('button', { name: '重试' })).toBeTruthy()
    expect(screen.queryByText('Business application')).toBeNull()
  })

  it('offers retry only for a retryable database failure', async () => {
    retry.mockResolvedValue({ phase: 'checking' })
    render(
      <DatabaseStartupGate>
        <div>Business application</div>
      </DatabaseStartupGate>
    )
    act(() =>
      publish({
        phase: 'blocked',
        error: {
          code: 'database_open_failed',
          message: 'Soma could not open its database.',
          retryable: true
        }
      })
    )

    await act(async () => screen.getByRole('button', { name: 'Retry' }).click())
    expect(retry).toHaveBeenCalledOnce()
  })

  it('renders per-error guidance and keeps diagnostics local', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    render(
      <DatabaseStartupGate>
        <div>Business application</div>
      </DatabaseStartupGate>
    )
    act(() =>
      publish({
        phase: 'blocked',
        error: {
          code: 'database_newer_than_app',
          message: 'The database was updated by a newer version of Soma.',
          migrationId: '0009_vision_evidence',
          retryable: false,
          diagnostics: 'App version: 0.9.2 (darwin-arm64)\n\nError: boom'
        }
      })
    )

    expect(screen.getByText('Why this happened')).toBeTruthy()
    expect(screen.getByText('How to fix')).toBeTruthy()
    expect(screen.getByText(/last written by a newer release/)).toBeTruthy()
    expect(screen.getByText(/database_newer_than_app/)).toBeTruthy()
    expect(screen.getByText(/0009_vision_evidence/)).toBeTruthy()

    await act(async () => screen.getByRole('button', { name: 'View diagnostics' }).click())

    expect(open).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeTruthy()
    const details = screen.getByLabelText('Error details') as HTMLTextAreaElement
    expect(details.value).toContain('Error: boom')
    expect(document.body.textContent).not.toMatch(/GitHub/i)
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(
      screen.getByRole('link', { name: 'Open the Soma help center' }).getAttribute('href')
    ).toBe(APP.links.docs)

    fireEvent.change(details, { target: { value: 'Error: reviewed and edited' } })
    expect(details.value).toBe('Error: reviewed and edited')
  })
  it('shows storage recovery guidance for a retryable validation-query failure', () => {
    render(
      <DatabaseStartupGate>
        <div>Business application</div>
      </DatabaseStartupGate>
    )
    act(() =>
      publish({
        phase: 'blocked',
        error: {
          code: 'database_open_failed',
          message: 'Soma could not open its database.',
          retryable: true
        }
      })
    )
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy()
    expect(
      screen.getByText(
        'Quit other copies of Soma, check free disk space and folder permissions, then retry.'
      )
    ).toBeTruthy()
    expect(screen.queryByText(/Part of the stored data doesn't match/)).toBeNull()
  })

  it('does not render staged startup copy, elapsed time, or invented progress', async () => {
    await act(async () => {
      render(
        <DatabaseStartupGate>
          <div>Business application</div>
        </DatabaseStartupGate>
      )
    })

    expect(screen.queryByRole('list', { name: 'Startup progress' })).toBeNull()
    expect(screen.queryByText('Checking your data')).toBeNull()
    expect(screen.queryByText('Starting the research service')).toBeNull()
    expect(screen.queryByText(/few seconds|Elapsed:/u)).toBeNull()
    expect(screen.queryByText(/\d+%/u)).toBeNull()

    act(() => publish({ phase: 'migrating', migrationId: '0001' }))
    expect(screen.queryByText('Updating your data')).toBeNull()
    expect(screen.queryByText('Updating database…')).toBeNull()
    expect(screen.queryByText(/Keep Soma open while this finishes/u)).toBeNull()

    act(() => publish({ phase: 'starting' }))
    expect(screen.queryByText('Updating your data')).toBeNull()
    expect(screen.queryByText('Starting the research service')).toBeNull()
    expect(screen.queryByText(/Elapsed:/u)).toBeNull()
    expect(screen.queryByText(/\d+%/u)).toBeNull()
  })

  it('backs up a foreign database only after an explicit second confirmation', async () => {
    let finish!: (state: DatabaseStartupState) => void
    recoverForeignDatabase.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve
        })
    )
    render(
      <DatabaseStartupGate>
        <div>Business application</div>
      </DatabaseStartupGate>
    )
    act(() =>
      publish({
        phase: 'blocked',
        error: {
          code: 'database_history_invalid',
          message: 'The database migration history could not be verified.',
          retryable: false
        }
      })
    )

    fireEvent.click(screen.getByRole('button', { name: 'Start with a new database' }))
    expect(screen.getByText('Start with a new database?')).toBeTruthy()
    expect(screen.getByText(/Nothing is deleted/u)).toBeTruthy()
    expect(recoverForeignDatabase).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Move files and continue' }))
    expect(recoverForeignDatabase).toHaveBeenCalledOnce()
    expect(
      screen.getAllByRole('button', { name: 'Preparing a new database…' }).length
    ).toBeGreaterThan(0)

    await act(async () => finish({ phase: 'starting' }))
    expect(screen.queryByText('Start with a new database?')).toBeNull()
    expect(screen.queryByText('Business application')).toBeNull()
  })

  it('keeps the blocked database and retry path visible when the backup fails', async () => {
    recoverForeignDatabase.mockRejectedValue(new Error('disk full'))
    render(
      <DatabaseStartupGate>
        <div>Business application</div>
      </DatabaseStartupGate>
    )
    act(() =>
      publish({
        phase: 'blocked',
        error: {
          code: 'database_history_invalid',
          message: 'The database migration history could not be verified.',
          retryable: false
        }
      })
    )

    fireEvent.click(screen.getByRole('button', { name: 'Start with a new database' }))
    await act(async () => {
      screen.getByRole('button', { name: 'Move files and continue' }).click()
    })

    expect(
      await screen.findByText(/Soma couldn't back up the database. Nothing was deleted./u)
    ).toBeTruthy()
    expect(screen.getByText('The database migration history could not be verified.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Start with a new database' })).toBeTruthy()
  })

  it('does not offer database replacement for an unrelated blocked error', () => {
    render(
      <DatabaseStartupGate>
        <div>Business application</div>
      </DatabaseStartupGate>
    )
    act(() =>
      publish({
        phase: 'blocked',
        error: {
          code: 'database_open_failed',
          message: 'Soma could not open its database.',
          retryable: true
        }
      })
    )

    expect(screen.queryByRole('button', { name: 'Start with a new database' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy()
  })
})
