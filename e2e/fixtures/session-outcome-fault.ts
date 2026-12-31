import { rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ElectronApplication, Page } from 'playwright'
import type { PersistedChatSession } from '../../src/shared/session-persistence'

type NativeApp = { readonly page: Page; readonly getStorageRoot: () => string }
type SessionIdentity = { projectId: string; sessionId: string }
type FaultRequest = SessionIdentity &
  (
    | { kind: 'terminal'; promptMessageId: string; executionId: string; startedAt: number }
    | { kind: 'submission'; prompt: string }
    | { kind: 'artifact-publication'; artifactRunId: string; artifactStorageSessionId: string }
  )
const nativeApplication = (app: NativeApp): ElectronApplication => {
  // The existing diagnostic fixture uses this same private native handle. Keep it contained here.
  const application = (app as unknown as { application?: ElectronApplication }).application
  if (!application) throw new Error('The Electron fixture native application is unavailable.')
  return application
}

export const readRawOutcomeSession = async (
  app: NativeApp,
  identity: SessionIdentity
): Promise<PersistedChatSession> =>
  nativeApplication(app).evaluate(async (_electron, input) => {
    const fs = process.getBuiltinModule('node:fs/promises')!
    const path = process.getBuiltinModule('node:path')!
    const root = process.env.OPEN_SCIENCE_E2E_STORAGE_ROOT
    if (!root || root !== process.env.OPEN_SCIENCE_CONFIG_ROOT)
      throw new Error('The outcome fixture requires isolated storage.')
    return JSON.parse(
      await fs.readFile(
        path.join(root, 'sessions', input.projectId, `${input.sessionId}.json`),
        'utf8'
      )
    ).session as PersistedChatSession
  }, identity)

export const readOutcomeArtifactRun = async (
  app: NativeApp,
  identity: SessionIdentity
): Promise<{ artifactRunId: string; artifactStorageSessionId: string }> => {
  const session = await readRawOutcomeSession(app, identity)
  const executionId = session.runtimeSessionAdmissions?.findLast(
    (admission) => admission.promptMessageId === session.activeRun?.promptMessageId
  )?.executionId
  if (!executionId) throw new Error('The Artifact execution was not admitted.')
  const dataRoot = await app.page.evaluate(
    async () => (await window.api.storage.getInfo()).dataRoot
  )
  return nativeApplication(app).evaluate(
    async (_electron, input) => {
      const fs = process.getBuiltinModule('node:fs/promises')!
      const path = process.getBuiltinModule('node:path')!
      const root = process.env.OPEN_SCIENCE_E2E_STORAGE_ROOT
      if (!root || root !== process.env.OPEN_SCIENCE_CONFIG_ROOT)
        throw new Error('The outcome fixture requires isolated storage.')
      if (
        path.resolve(input.dataRoot) !== path.resolve(root) &&
        !path.resolve(input.dataRoot).startsWith(path.resolve(root) + path.sep)
      )
        throw new Error('The Artifact root must belong to the isolated fixture.')
      const projectRoot = path.join(input.dataRoot, 'artifacts', input.projectId)
      for (const entry of await fs.readdir(projectRoot, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue
        const sessionRoot = path.join(projectRoot, entry.name)
        const candidates = [path.join(sessionRoot, '.pending', 'current-run.json')]
        const handoffs = path.join(sessionRoot, '.execution-handoffs')
        try {
          for (const filename of await fs.readdir(handoffs))
            if (filename.endsWith('.json')) candidates.push(path.join(handoffs, filename))
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
        }
        for (const candidate of candidates) {
          let handoff: Record<string, unknown>
          try {
            handoff = JSON.parse(await fs.readFile(candidate, 'utf8'))
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue
            throw error
          }
          if (handoff.appSessionId !== input.sessionId || handoff.executionId !== input.executionId)
            continue
          if (
            typeof handoff.artifactRunId !== 'string' ||
            typeof handoff.artifactStorageSessionId !== 'string'
          )
            throw new Error('The Artifact handoff lacks its exact storage scope.')
          return {
            artifactRunId: handoff.artifactRunId,
            artifactStorageSessionId: handoff.artifactStorageSessionId
          }
        }
      }
      throw new Error('The admitted Artifact execution handoff was not found.')
    },
    { ...identity, dataRoot, executionId }
  )
}

export const releaseOutcomeArtifact = async (app: NativeApp, sessionId: string): Promise<void> => {
  await nativeApplication(app).evaluate(async (_electron, id) => {
    const fs = process.getBuiltinModule('node:fs/promises')!
    const path = process.getBuiltinModule('node:path')!
    const root = process.env.OPEN_SCIENCE_E2E_STORAGE_ROOT
    const capture = process.env.OPEN_SCIENCE_E2E_HANDOFF_CAPTURE_ROOT
    if (!root || capture !== path.join(root, 'e2e-handoff-captures'))
      throw new Error('The outcome gate requires isolated storage.')
    await fs.mkdir(capture, { recursive: true })
    await fs.writeFile(
      path.join(capture, 'turn-outcome-artifact-release.json'),
      JSON.stringify({ sessionId: id })
    )
  }, sessionId)
}

// The Node backend owns writes; its source-test preload reads this isolated control file.
export const installSessionOutcomeFault = async (
  app: NativeApp,
  request: FaultRequest
): Promise<{ hits: () => Promise<number>; restore: () => Promise<void> }> => {
  const application = nativeApplication(app)
  const dataRoot = await app.page.evaluate(
    async () => (await window.api.storage.getInfo()).dataRoot
  )
  await application.evaluate(
    async (_electron, input) => {
      const fs = process.getBuiltinModule('node:fs/promises')!
      const path = process.getBuiltinModule('node:path')!
      const root = process.env.OPEN_SCIENCE_E2E_STORAGE_ROOT
      if (
        !root ||
        root !== process.env.OPEN_SCIENCE_CONFIG_ROOT ||
        root !== process.env.OPEN_SCIENCE_STORAGE_ROOT ||
        !root.includes('open-science-electron-e2e-')
      )
        throw new Error('Refusing an outcome fault outside fixture-owned storage.')
      await fs.rm(path.join(root, 'e2e-session-outcome-hits'), { force: true })
      const control = path.join(root, 'e2e-session-outcome-fault.json')
      // Publish complete JSON atomically: the backend reads this during unrelated writes too.
      await fs.writeFile(`${control}.tmp`, JSON.stringify(input), { flag: 'wx' })
      try {
        await fs.link(`${control}.tmp`, control)
      } finally {
        await fs.rm(`${control}.tmp`, { force: true })
      }
    },
    { ...request, dataRoot }
  )
  return {
    hits: () =>
      application.evaluate(async () => {
        const fs = process.getBuiltinModule('node:fs/promises')!
        const path = process.getBuiltinModule('node:path')!
        try {
          return (
            await fs.readFile(
              path.join(process.env.OPEN_SCIENCE_E2E_STORAGE_ROOT!, 'e2e-session-outcome-hits'),
              'utf8'
            )
          )
            .trim()
            .split('\n').length
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === 'ENOENT') return 0
          throw error
        }
      }),
    restore: () =>
      application.evaluate(async () => {
        const fs = process.getBuiltinModule('node:fs/promises')!
        const path = process.getBuiltinModule('node:path')!
        await fs.rm(
          path.join(process.env.OPEN_SCIENCE_E2E_STORAGE_ROOT!, 'e2e-session-outcome-fault.json'),
          { force: true }
        )
      })
  }
}

// Pause one real IPC request immediately before Main admission, retaining the actual prepared
// Session on disk. The crash journey kills this isolated process; no Session JSON is fabricated.
export const holdOutcomeAdmission = async (
  app: NativeApp,
  prompt: string
): Promise<{
  captured: () => Promise<
    { projectId: string; sessionId: string; promptMessageId: string } | undefined
  >
  restore: () => Promise<void>
}> => {
  const application = nativeApplication(app)
  await application.evaluate(async (_electron, expectedPrompt) => {
    const fs = process.getBuiltinModule('node:fs/promises')!
    const path = process.getBuiltinModule('node:path')!
    const root = process.env.OPEN_SCIENCE_E2E_STORAGE_ROOT
    if (
      !root ||
      root !== process.env.OPEN_SCIENCE_CONFIG_ROOT ||
      !root.includes('open-science-electron-e2e-')
    ) {
      throw new Error('Refusing an admission gate outside fixture-owned storage.')
    }
    await Promise.all([
      fs.rm(path.join(root, '.e2e-hold-session-new'), { force: true }),
      fs.rm(path.join(root, '.e2e-hold-prompt-dispatch-captured.json'), { force: true }),
      fs.rm(path.join(root, '.e2e-release-prompt-dispatch'), { force: true })
    ])
    await fs.writeFile(
      path.join(root, '.e2e-hold-prompt-dispatch'),
      JSON.stringify({ prompt: expectedPrompt }),
      'utf8'
    )
  }, prompt)
  return {
    captured: async () => {
      const dispatch = await application.evaluate(async () => {
        const fs = process.getBuiltinModule('node:fs/promises')!
        const path = process.getBuiltinModule('node:path')!
        const root = process.env.OPEN_SCIENCE_E2E_STORAGE_ROOT
        if (
          !root ||
          root !== process.env.OPEN_SCIENCE_CONFIG_ROOT ||
          !root.includes('open-science-electron-e2e-')
        )
          throw new Error('Refusing an admission gate outside fixture-owned storage.')
        let captured: { sessionId?: unknown; promptMessageId?: unknown }
        try {
          captured = JSON.parse(
            await fs.readFile(path.join(root, '.e2e-hold-prompt-dispatch-captured.json'), 'utf8')
          ) as typeof captured
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
          throw error
        }
        if (typeof captured.sessionId !== 'string' || typeof captured.promptMessageId !== 'string')
          throw new Error('The prompt dispatch hold did not capture a complete request.')
        return {
          sessionId: captured.sessionId,
          promptMessageId: captured.promptMessageId
        }
      })
      if (!dispatch) return undefined
      const session = await app.page.evaluate(
        async ({ sessionId, prompt }) => {
          const matching = (await window.api.sessions.loadAll()).sessions.find(
            (candidate) => candidate.id === sessionId
          )
          return matching &&
            matching.messages.some(
              (message) => message.role === 'user' && message.content === prompt
            )
            ? matching
            : undefined
        },
        { sessionId: dispatch.sessionId, prompt }
      )
      if (!session) return undefined
      return {
        projectId: session.projectId,
        sessionId: session.id,
        promptMessageId: dispatch.promptMessageId
      }
    },
    restore: async () => {
      const root = app.getStorageRoot()
      await writeFile(join(root, '.e2e-release-prompt-dispatch'), 'release', 'utf8')
      await rm(join(root, '.e2e-hold-prompt-dispatch'), { force: true })
      await rm(join(root, '.e2e-hold-prompt-dispatch-captured.json'), { force: true })
    }
  }
}
