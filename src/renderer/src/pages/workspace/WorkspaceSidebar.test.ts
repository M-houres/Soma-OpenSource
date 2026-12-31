import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

const workspaceSidebarSource = readFileSync(resolve(__dirname, 'WorkspaceSidebar.tsx'), 'utf8')
const sessionRowStatusSource = readFileSync(resolve(__dirname, 'session-row-status.ts'), 'utf8')
const mainCssSource = readFileSync(resolve(__dirname, '../../assets/main.css'), 'utf8')

describe('workspace sidebar session status indicators', () => {
  // The active session states need real theme tokens so Tailwind emits visible dot colors.
  it('uses defined semantic colors for running and permission-waiting sessions', () => {
    expect(sessionRowStatusSource).toContain(
      "running: 'bg-session-running ring-2 ring-session-running/20'"
    )
    expect(sessionRowStatusSource).toContain(
      "'waiting-permission': 'bg-session-waiting ring-2 ring-session-waiting/25'"
    )
    expect(workspaceSidebarSource).not.toContain('bg-chart-2')
    expect(workspaceSidebarSource).not.toContain('bg-chart-3')
    expect(sessionRowStatusSource).not.toContain('bg-chart-2')
    expect(sessionRowStatusSource).not.toContain('bg-chart-3')

    expect(mainCssSource).toContain('--color-session-running: var(--session-running);')
    expect(mainCssSource).toContain('--color-session-waiting: var(--session-waiting);')
    expect(mainCssSource).toContain('--session-running: #006e63;')
    expect(mainCssSource).toContain('--session-running: #2fb8a6;')
    expect(mainCssSource).toContain('--session-waiting:')
  })
})
