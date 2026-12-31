import { createHash } from 'node:crypto'
import { createServer } from 'node:net'
import { win32 } from 'node:path'

export type ConfigInstanceGuard =
  | {
      status: 'acquired'
      close: () => Promise<void>
    }
  | { status: 'occupied' }
  | { status: 'unsupported' }

type ConfigInstanceGuardOptions = {
  configRoot: string
  platform?: NodeJS.Platform
}

export const configInstancePipeName = (configRoot: string): string => {
  const identity = win32.resolve(configRoot).replace(/\//gu, '\\').toLowerCase()
  const digest = createHash('sha256').update(identity).digest('hex').slice(0, 24)
  return `\\\\.\\pipe\\soma-config-instance-${digest}`
}

/**
 * Electron's built-in single-instance lock is scoped to the selected Chromium profile. Upgraded
 * installations can expose both the legacy and current profile names, which then allow two desktop
 * processes to write the same Soma config root. This process-lifetime named pipe closes that gap
 * without merging user profiles or deleting either one.
 *
 * The result is explicitly three-state: `unsupported` only says this platform has no config-root
 * guard, never that another instance owns the root; `occupied` means another process already listens
 * on this config root's pipe. Callers must not conflate the two.
 */
export const acquireConfigInstanceGuard = async (
  options: ConfigInstanceGuardOptions
): Promise<ConfigInstanceGuard> => {
  if ((options.platform ?? process.platform) !== 'win32') return { status: 'unsupported' }

  const server = createServer((socket) => socket.end())
  const pipeName = configInstancePipeName(options.configRoot)
  try {
    await new Promise<void>((resolveListen, rejectListen) => {
      const onError = (error: Error): void => {
        server.off('listening', onListening)
        rejectListen(error)
      }
      const onListening = (): void => {
        server.off('error', onError)
        resolveListen()
      }
      server.once('error', onError)
      server.once('listening', onListening)
      server.listen(pipeName)
    })
  } catch (error) {
    server.close()
    if ((error as NodeJS.ErrnoException).code === 'EADDRINUSE') return { status: 'occupied' }
    throw error
  }

  server.unref()
  return {
    status: 'acquired',
    close: () =>
      new Promise<void>((resolveClose) => {
        if (!server.listening) {
          resolveClose()
          return
        }
        server.close(() => resolveClose())
      })
  }
}
