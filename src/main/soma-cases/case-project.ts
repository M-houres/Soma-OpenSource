import { lstat, mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, resolve } from 'node:path'

import type { Project } from '../../shared/projects'
import { PROJECT_DESCRIPTION_MAX_LENGTH, PROJECT_NAME_MAX_LENGTH } from '../../shared/projects'
import {
  SOMA_CASE_PROJECT_RECEIPT_PATH,
  type SomaCaseProjectReceipt
} from '../../shared/soma-cases'
import type { ProjectRepository } from '../projects/repository'

import {
  clearSomaCaseImportOwner,
  importSomaCaseArchive,
  type SomaCaseArchiveIssue,
  type SomaCaseArchiveStage,
  type SomaCaseArchiveSummary
} from './case-archive'
import { getSomaProjectResourceRoot, SOMA_PROJECTS_DIR } from './project-resources'
import { createSomaCaseScriptLock, writeSomaCaseScriptLock } from './case-script-lock'

export type SomaCaseProjectCopyIssueCode =
  | 'invalid-stage'
  | 'invalid-data-root'
  | 'invalid-project-metadata'
  | 'case-copy-failed'
  | 'project-create-failed'
  | 'project-path-conflict'
  | 'project-materialize-failed'
  | 'rollback-failed'
  | 'io-error'

export type SomaCaseProjectCopyIssue = Readonly<{
  code: SomaCaseProjectCopyIssueCode
  path: string
  message: string
}>

export type SomaCaseProjectRepository = Pick<ProjectRepository, 'create' | 'delete'>

export type SomaCaseProjectCopyOptions = Readonly<{
  projectRepository: SomaCaseProjectRepository
  dataRoot: string
  projectName?: string
  projectDescription?: string
  entitlementAccountId?: string
  prepareProjectResources?(projectId: string): Promise<void>
}>

export type SomaCaseProjectCopyValue = Readonly<{
  projectId: string
  projectPath: string
  summary: SomaCaseArchiveSummary
}>

export type SomaCaseProjectCopyResult =
  | Readonly<{ ok: true; value: SomaCaseProjectCopyValue }>
  | Readonly<{ ok: false; issues: readonly SomaCaseProjectCopyIssue[] }>

class SomaCaseProjectCopyFailure extends Error {
  constructor(readonly issue: SomaCaseProjectCopyIssue) {
    super(issue.message)
    this.name = 'SomaCaseProjectCopyFailure'
  }
}

const fail = (code: SomaCaseProjectCopyIssueCode, path: string, message: string): never => {
  throw new SomaCaseProjectCopyFailure({ code, path, message })
}

const isMissing = (error: unknown): boolean =>
  error instanceof Error && 'code' in error && error.code === 'ENOENT'

const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

const issueFromError = (error: unknown): SomaCaseProjectCopyIssue => {
  if (error instanceof SomaCaseProjectCopyFailure) return error.issue
  return { code: 'io-error', path: '(root)', message: errorMessage(error) }
}

const archiveIssue = (issue: SomaCaseArchiveIssue): SomaCaseProjectCopyIssue => ({
  code: 'case-copy-failed',
  path: issue.path,
  message: issue.message
})

const validateStageDirectory = async (stage: SomaCaseArchiveStage): Promise<string> => {
  if (!stage.stagingDirectory.trim() || !isAbsolute(stage.stagingDirectory)) {
    fail('invalid-stage', stage.stagingDirectory || '(empty)', 'Staging path must be absolute.')
  }

  let details
  try {
    details = await lstat(stage.stagingDirectory)
  } catch (error) {
    if (isMissing(error)) {
      fail('invalid-stage', stage.stagingDirectory, 'The staging directory no longer exists.')
    }
    throw error
  }
  if (!details.isDirectory() || details.isSymbolicLink()) {
    fail(
      'invalid-stage',
      stage.stagingDirectory,
      'The staging directory must be a real directory, not a link or file.'
    )
  }
  if (
    stage.casePackage.id !== stage.summary.id ||
    stage.casePackage.version !== stage.summary.version
  ) {
    fail('invalid-stage', 'case.yaml', 'The stage summary does not match its case package.')
  }
  return resolve(stage.stagingDirectory)
}

const validateDataRoot = async (dataRoot: string): Promise<string> => {
  if (!dataRoot.trim() || !isAbsolute(dataRoot)) {
    fail('invalid-data-root', dataRoot || '(empty)', 'Data root must be an absolute path.')
  }

  let details
  try {
    details = await lstat(dataRoot)
  } catch (error) {
    if (isMissing(error)) {
      fail('invalid-data-root', dataRoot, 'The data root does not exist.')
    }
    throw error
  }
  if (!details.isDirectory() || details.isSymbolicLink()) {
    fail('invalid-data-root', dataRoot, 'The data root must be a real directory.')
  }
  return resolve(dataRoot)
}

const validateProjectsRoot = async (projectsRoot: string): Promise<void> => {
  try {
    const details = await lstat(projectsRoot)
    if (!details.isDirectory() || details.isSymbolicLink()) {
      fail('invalid-data-root', projectsRoot, 'The projects directory must be a real directory.')
    }
  } catch (error) {
    if (isMissing(error)) return
    throw error
  }
}

const resolveProjectMetadata = (
  stage: SomaCaseArchiveStage,
  options: SomaCaseProjectCopyOptions
): Readonly<{ name: string; description: string }> => {
  const name = (options.projectName ?? stage.casePackage.title).trim()
  if (!name) {
    fail('invalid-project-metadata', 'name', 'Project name is required.')
  }
  if (name.length > PROJECT_NAME_MAX_LENGTH) {
    fail(
      'invalid-project-metadata',
      'name',
      `Project name exceeds the ${PROJECT_NAME_MAX_LENGTH}-character limit.`
    )
  }

  const description = (options.projectDescription ?? stage.casePackage.summary).trim()
  if (description.length > PROJECT_DESCRIPTION_MAX_LENGTH) {
    fail(
      'invalid-project-metadata',
      'description',
      `Project description exceeds the ${PROJECT_DESCRIPTION_MAX_LENGTH}-character limit.`
    )
  }
  return { name, description }
}

const sameJson = (left: unknown, right: unknown): boolean =>
  JSON.stringify(left) === JSON.stringify(right)

const assertStageContentUnchanged = (
  original: SomaCaseArchiveStage,
  copied: SomaCaseArchiveStage
): void => {
  if (
    !sameJson(original.casePackage, copied.casePackage) ||
    !sameJson(original.dataManifest, copied.dataManifest) ||
    !sameJson(original.summary, copied.summary)
  ) {
    fail(
      'invalid-stage',
      'case.yaml',
      'Staging content changed after validation. Re-import the case package before creating a project.'
    )
  }
}

const assertProjectPathAvailable = async (projectPath: string): Promise<void> => {
  try {
    await lstat(projectPath)
  } catch (error) {
    if (isMissing(error)) return
    throw error
  }
  fail('project-path-conflict', projectPath, 'The target project directory already exists.')
}

const rollback = async (
  options: SomaCaseProjectCopyOptions,
  project: Project | undefined,
  materialized: SomaCaseArchiveStage | undefined,
  targetPath: string | undefined,
  moved: boolean
): Promise<readonly SomaCaseProjectCopyIssue[]> => {
  const issues: SomaCaseProjectCopyIssue[] = []

  if (moved && targetPath) {
    try {
      await rm(targetPath, { recursive: true, force: true })
    } catch (error) {
      issues.push({
        code: 'rollback-failed',
        path: targetPath,
        message: `Could not remove the incomplete project directory: ${errorMessage(error)}`
      })
    }
  }

  if (project) {
    try {
      await options.projectRepository.delete(project.id)
    } catch (error) {
      issues.push({
        code: 'rollback-failed',
        path: project.id,
        message: `Could not remove the new Project record: ${errorMessage(error)}`
      })
    }
  }

  if (materialized) {
    try {
      await materialized.discard()
    } catch (error) {
      issues.push({
        code: 'rollback-failed',
        path: materialized.stagingDirectory,
        message: `Could not remove the temporary case copy: ${errorMessage(error)}`
      })
    }
  }

  return issues
}

export const formatSomaCaseProjectCopyIssues = (
  issues: readonly SomaCaseProjectCopyIssue[]
): string => issues.map((issue) => `${issue.path}: ${issue.message}`).join('\n')

export const createSomaCaseProjectCopy = async (
  stage: SomaCaseArchiveStage,
  options: SomaCaseProjectCopyOptions
): Promise<SomaCaseProjectCopyResult> => {
  let materialized: SomaCaseArchiveStage | undefined
  let project: Project | undefined
  let targetPath: string | undefined
  let moved = false

  try {
    const stageDirectory = await validateStageDirectory(stage)
    const dataRoot = await validateDataRoot(options.dataRoot)
    const projectsRoot = join(dataRoot, SOMA_PROJECTS_DIR)
    await validateProjectsRoot(projectsRoot)
    const metadata = resolveProjectMetadata(stage, options)

    const imported = await importSomaCaseArchive(stageDirectory, {
      stagingRoot: projectsRoot
    })
    if (!imported.ok) {
      return { ok: false, issues: imported.issues.map(archiveIssue) }
    }
    materialized = imported.value
    assertStageContentUnchanged(stage, materialized)

    let createdProject: Project
    try {
      createdProject = await options.projectRepository.create(metadata)
    } catch (error) {
      throw new SomaCaseProjectCopyFailure({
        code: 'project-create-failed',
        path: 'Project',
        message: `Could not create the Project record: ${errorMessage(error)}`
      })
    }
    project = createdProject

    targetPath = getSomaProjectResourceRoot(dataRoot, createdProject.id)
    await assertProjectPathAvailable(targetPath)

    try {
      await rename(materialized.stagingDirectory, targetPath)
    } catch (error) {
      fail(
        'project-materialize-failed',
        targetPath,
        `Could not move the validated case copy into the project: ${errorMessage(error)}`
      )
    }
    moved = true
    await clearSomaCaseImportOwner(materialized.stagingDirectory).catch(() => undefined)

    const receipt: SomaCaseProjectReceipt = {
      schemaVersion: 1,
      caseId: stage.casePackage.id,
      version: stage.casePackage.version,
      title: stage.casePackage.title,
      importedAt: new Date().toISOString(),
      ...(options.entitlementAccountId
        ? { entitlementAccountId: options.entitlementAccountId }
        : {})
    }
    const receiptPath = join(targetPath, ...SOMA_CASE_PROJECT_RECEIPT_PATH.split('/'))
    try {
      await mkdir(dirname(receiptPath), { recursive: true, mode: 0o700 })
      await writeFile(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`, {
        encoding: 'utf8',
        mode: 0o600,
        flag: 'wx'
      })
    } catch (error) {
      fail(
        'project-materialize-failed',
        receiptPath,
        `Could not write the Project case receipt: ${errorMessage(error)}`
      )
    }

    try {
      await writeSomaCaseScriptLock(
        targetPath,
        await createSomaCaseScriptLock({
          root: targetPath,
          casePackage: stage.casePackage,
          dataManifest: stage.dataManifest
        })
      )
    } catch (error) {
      fail(
        'project-materialize-failed',
        '.soma-case/scripts.lock.json',
        `Could not pin the case entrypoint scripts: ${errorMessage(error)}`
      )
    }

    if (options.prepareProjectResources) {
      try {
        await options.prepareProjectResources(createdProject.id)
      } catch (error) {
        fail(
          'project-materialize-failed',
          'resources.lock.yaml',
          `Could not pin the case resources: ${errorMessage(error)}`
        )
      }
    }

    return {
      ok: true,
      value: {
        projectId: createdProject.id,
        projectPath: targetPath,
        summary: materialized.summary
      }
    }
  } catch (error) {
    const rollbackIssues = await rollback(options, project, materialized, targetPath, moved)
    return { ok: false, issues: [issueFromError(error), ...rollbackIssues] }
  }
}
