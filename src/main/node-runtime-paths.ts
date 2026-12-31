import { join } from 'node:path'

type NodeRuntimePathEnvironment = Readonly<Record<string, string | undefined>>

const nonEmpty = (value: string | undefined): string | undefined =>
  value !== undefined && value.trim().length > 0 ? value : undefined

// The backend normally derives its resource root from its compiled entry point. A packaged desktop
// launches that backend from `<resources>/backend`, while the desktop-owned Skill packages live at
// `<resources>/app.asar.unpacked/resources`. Reuse the host roots handed down by Electron so backend
// resource lookups resolve against the application the user is actually running.
const resolveNodeRuntimePaths = (input: {
  applicationPath: string
  environment: NodeRuntimePathEnvironment
}): { applicationPath: string; resourcesPath: string } => {
  const hosted = input.environment.OPEN_SCIENCE_HOST_PACKAGED === '1'
  const applicationPath =
    (hosted ? nonEmpty(input.environment.OPEN_SCIENCE_APPLICATION_PATH) : undefined) ??
    input.applicationPath
  const resourcesPath =
    (hosted ? nonEmpty(input.environment.OPEN_SCIENCE_RESOURCES_PATH) : undefined) ??
    join(input.applicationPath, 'resources')
  return { applicationPath, resourcesPath }
}

export { resolveNodeRuntimePaths }
