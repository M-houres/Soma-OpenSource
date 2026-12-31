import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { ToolDescriptor } from '@aipoch/connector-core'
import type { SomaResourceLock } from '../../shared/soma-resource-lock'
import { PROJECT_RESOURCES_MISMATCH_MESSAGE } from '../../shared/public-error'

import {
  assertSomaProjectResourceLockRefreshable,
  assertSomaResourceLockMatchesRequirements,
  buildSomaProjectResourceLock,
  canonicalJson,
  connectorSchemaDigest,
  createSomaProjectResourceLockPreparer,
  createSomaProjectResourceLockRefresher,
  createSomaProjectResourceLockVerifier,
  selectSomaResourceLockForRequirements,
  SomaResourceLockRequirementsMismatchError,
  SomaResourceRequirementsUnavailableError,
  SomaProjectResourceLockUnavailableError
} from './resource-lock-builder'
import {
  getSomaProjectResourceLockPath,
  getSomaProjectResourceRoot,
  readSomaProjectResourceLock
} from './project-resources'

const roots: string[] = []
const fixture = async (): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), 'soma-lock-builder-'))
  roots.push(root)
  return root
}

const skillDir = async (root: string, id: string, body: string): Promise<string> => {
  const directory = join(root, id)
  await mkdir(directory, { recursive: true })
  await writeFile(join(directory, 'SKILL.md'), `---\nname: ${id}\n---\n${body}\n`, 'utf8')
  return directory
}

const tool = (overrides: Partial<ToolDescriptor> = {}): ToolDescriptor => ({
  id: 'search',
  connector: 'pubmed',
  description: 'Search literature',
  input: { type: 'object', properties: { q: { type: 'string' } } },
  ...overrides
})

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

describe('Soma Project resource lock builder', () => {
  it('keeps explicit lock repair available for every Project kind', () => {
    expect(() => assertSomaProjectResourceLockRefreshable({ status: 'missing' })).not.toThrow()
    expect(() => assertSomaProjectResourceLockRefreshable({ status: 'valid' })).not.toThrow()
    expect(() => assertSomaProjectResourceLockRefreshable({ status: 'invalid' })).not.toThrow()
  })

  it('locks only enabled, available Skills from their real package bytes', async () => {
    const root = await fixture()
    const enabledDir = await skillDir(root, 'enabled-skill', 'version one')
    const disabledDir = await skillDir(root, 'disabled-skill', 'disabled')
    const lock = await buildSomaProjectResourceLock({
      skills: [
        { id: 'enabled-skill', enabled: true, available: true },
        { id: 'disabled-skill', enabled: false, available: true }
      ],
      hostSkills: [
        { id: 'enabled-skill', source: 'featured', sourceDir: enabledDir },
        { id: 'disabled-skill', source: 'featured', sourceDir: disabledDir }
      ],
      connectors: [],
      getConnectorTools: () => []
    })

    expect(lock.resources).toHaveLength(1)
    expect(lock.resources[0]).toMatchObject({
      kind: 'skill',
      id: 'enabled-skill',
      source: 'featured',
      snapshotId: null
    })
    expect(lock.resources[0]?.version).toMatch(/^0\.0\.0\+sha256\.[a-f0-9]{64}$/u)

    await writeFile(join(enabledDir, 'SKILL.md'), 'changed', 'utf8')
    const changed = await buildSomaProjectResourceLock({
      skills: [{ id: 'enabled-skill', enabled: true }],
      hostSkills: [{ id: 'enabled-skill', source: 'featured', sourceDir: enabledDir }],
      connectors: [],
      getConnectorTools: () => []
    })
    expect(changed.resources[0]?.version).not.toBe(lock.resources[0]?.version)
  })

  it('resolves scoped Skill requirements through source prefixes and retired aliases', async () => {
    const root = await fixture()
    const directory = await skillDir(root, 'imported-variant-annotation', 'content')
    const lock = await buildSomaProjectResourceLock({
      skills: [{ id: 'imported-variant-annotation', enabled: true, available: true }],
      hostSkills: [{ id: 'imported-variant-annotation', source: 'imported', sourceDir: directory }],
      connectors: [],
      getConnectorTools: () => [],
      scope: { skillIds: new Set(['variant-annotation']) }
    })

    expect(lock.resources).toEqual([
      expect.objectContaining({ kind: 'skill', id: 'imported-variant-annotation' })
    ])
  })

  it('hashes only the agent-facing Connector schema and locks enabled tools', async () => {
    const first = connectorSchemaDigest([tool()])
    const reordered = connectorSchemaDigest([
      tool({ input: { properties: { q: { type: 'string' } }, type: 'object' } })
    ])
    const changed = connectorSchemaDigest([tool({ description: 'Changed contract' })])
    expect(reordered).toBe(first)
    expect(changed).not.toBe(first)

    const lock = await buildSomaProjectResourceLock({
      skills: [],
      hostSkills: [],
      connectors: [
        { id: 'pubmed', enabled: true },
        { id: 'disabled', enabled: false }
      ],
      getConnectorTools: (id) => (id === 'pubmed' ? [tool()] : [])
    })
    expect(lock.resources).toEqual([
      expect.objectContaining({
        kind: 'connector',
        id: 'pubmed',
        toolSchemaHash: first,
        version: `0.0.0+sha256.${first}`
      })
    ])
  })

  it('creates once per Project without overwriting an existing lock', async () => {
    const root = await fixture()
    const skillDirectory = await skillDir(root, 'literature-review', 'one')
    const getConnectorTools = vi.fn(() => [tool()])
    const prepare = createSomaProjectResourceLockPreparer({
      dataRoot: root,
      listSkills: async () => [{ id: 'literature-review', enabled: true }],
      listHostSkills: async () => [
        { id: 'literature-review', source: 'featured', sourceDir: skillDirectory }
      ],
      listConnectors: async () => [{ id: 'pubmed', enabled: true }],
      getConnectorTools
    })

    await prepare('project-a')
    const first = await readSomaProjectResourceLock(root, 'project-a')
    await prepare('project-a')
    const second = await readSomaProjectResourceLock(root, 'project-a')

    expect(first?.resources).toHaveLength(2)
    expect(second).toEqual(first)
    expect(getConnectorTools).toHaveBeenCalledTimes(1)
  })

  it('pins only core Skills for an ordinary Research Project', async () => {
    const root = await fixture()
    const coreDir = await skillDir(root, 'literature-review', 'core')
    const optionalDir = await skillDir(root, 'unrelated-skill', 'optional')
    const prepare = createSomaProjectResourceLockPreparer({
      dataRoot: root,
      listSkills: async () => [
        { id: 'literature-review', enabled: true },
        { id: 'unrelated-skill', enabled: true }
      ],
      listHostSkills: async () => [
        { id: 'literature-review', source: 'featured', sourceDir: coreDir },
        { id: 'unrelated-skill', source: 'featured', sourceDir: optionalDir }
      ],
      listConnectors: async () => [],
      getConnectorTools: () => []
    })

    await prepare('project-core')

    const lock = await readSomaProjectResourceLock(root, 'project-core')
    expect(lock?.resources.map(({ id }) => id)).toEqual(['literature-review'])
  })

  it('does not add a newly enabled unrelated Skill when refreshing a Project', async () => {
    const root = await fixture()
    const coreDir = await skillDir(root, 'literature-review', 'core')
    const optionalDir = await skillDir(root, 'unrelated-skill', 'optional')
    const dependencies = {
      dataRoot: root,
      listSkills: async () => [
        { id: 'literature-review', enabled: true },
        { id: 'unrelated-skill', enabled: true }
      ],
      listHostSkills: async () => [
        { id: 'literature-review', source: 'featured' as const, sourceDir: coreDir },
        { id: 'unrelated-skill', source: 'featured' as const, sourceDir: optionalDir }
      ],
      listConnectors: async () => [],
      getConnectorTools: () => []
    }
    await createSomaProjectResourceLockPreparer(dependencies)('project-refresh')

    await createSomaProjectResourceLockRefresher(dependencies)('project-refresh', {
      mode: 'apply'
    })

    const lock = await readSomaProjectResourceLock(root, 'project-refresh')
    expect(lock?.resources.map(({ id }) => id)).toEqual(['literature-review'])
  })

  it('rebuilds a missing case lock from the case declaration only', async () => {
    const root = await fixture()
    const coreDir = await skillDir(root, 'literature-review', 'core')
    const optionalDir = await skillDir(root, 'unrelated-skill', 'optional')
    const projectRoot = getSomaProjectResourceRoot(root, 'case-project')
    await mkdir(projectRoot, { recursive: true })
    await writeFile(
      join(projectRoot, 'case.yaml'),
      `schemaVersion: 1
id: resource-case
version: 1.0.0
title: Resource case
summary: A case used to verify resource locking.
domain: Bioinformatics
domainTags: [genomics]
researchQuestion: Which resources are required?
difficulty: intermediate
estimatedMinutes: 30
pricingEligibility: free
requiredResources:
  skills:
    - id: literature-review
      required: true
  connectors:
    - id: pubmed
      required: true
  models:
    requiredCapabilities: [tool-use]
  permissions:
    default: ask
dataManifest:
  manifestPath: data/manifest.yaml
  downloadRequired: false
  totalDownloadBytes: 0
  access: public
  rawDataBundled: false
workflow:
  entry: workflow/steps.yaml
  validation: workflow/validation.yaml
  steps:
    - id: run
      run: workflow/run.py
      outputs: [results]
      successCriteria: [completed]
      requiresApproval: false
      skippable: false
      estimatedMinutes: 1
validation:
  path: workflow/validation.yaml
  checks:
    - id: run
      kind: file-exists
      target: results/table.csv
exports:
  soma: true
  codex: true
  generic: true
compatibility:
  somaMinVersion: 1.0.0
  operatingSystems: [windows]
  runtimes: [python]
`,
      'utf8'
    )
    const dependencies = {
      dataRoot: root,
      listSkills: async () => [
        { id: 'literature-review', enabled: true },
        { id: 'unrelated-skill', enabled: true }
      ],
      listHostSkills: async () => [
        { id: 'literature-review', source: 'featured' as const, sourceDir: coreDir },
        { id: 'unrelated-skill', source: 'featured' as const, sourceDir: optionalDir }
      ],
      listConnectors: async () => [{ id: 'pubmed', enabled: true }],
      getConnectorTools: () => [tool()]
    }

    await createSomaProjectResourceLockRefresher(dependencies)('case-project', {
      mode: 'apply'
    })

    const lock = await readSomaProjectResourceLock(root, 'case-project')
    expect(lock?.resources.map(({ id }) => id)).toEqual(['literature-review', 'pubmed'])
  })

  it('pins only the resources a case actually requires and rejects missing requirements', () => {
    const available: SomaResourceLock = {
      schemaVersion: 1,
      resources: [
        {
          kind: 'skill' as const,
          id: 'required-skill',
          version: '1.0.0',
          contentDigest: 'a'.repeat(64),
          source: 'featured',
          snapshotId: null
        },
        {
          kind: 'skill' as const,
          id: 'optional-skill',
          version: '1.0.0',
          contentDigest: 'b'.repeat(64),
          source: 'featured',
          snapshotId: null
        },
        {
          kind: 'connector' as const,
          id: 'pubmed',
          version: '1.0.0',
          toolSchemaHash: 'c'.repeat(64)
        }
      ]
    }

    const lock = selectSomaResourceLockForRequirements(available, {
      skills: [
        { id: 'required-skill', required: true },
        { id: 'optional-skill', required: false }
      ],
      connectors: [{ id: 'pubmed', required: true }]
    })
    expect(lock.resources.map(({ id }) => id).sort()).toEqual(['pubmed', 'required-skill'])

    expect(() =>
      selectSomaResourceLockForRequirements(available, {
        skills: [{ id: 'missing-skill', required: true }],
        connectors: []
      })
    ).toThrowError(SomaResourceRequirementsUnavailableError)
  })

  it('requires the author lock to cover every required resource', () => {
    const lock: SomaResourceLock = { schemaVersion: 1, resources: [] }
    expect(() =>
      assertSomaResourceLockMatchesRequirements(lock, {
        skills: [{ id: 'literature-review', required: true }],
        connectors: []
      })
    ).toThrowError(SomaResourceLockRequirementsMismatchError)
    expect(() =>
      assertSomaResourceLockMatchesRequirements(lock, {
        skills: [{ id: 'literature-review', required: false }],
        connectors: []
      })
    ).not.toThrow()
  })

  it('matches renamed and prefixed Skills when selecting and validating a case lock', () => {
    const available: SomaResourceLock = {
      schemaVersion: 1,
      resources: [
        {
          kind: 'skill',
          id: 'imported-variant-annotation',
          version: '1.0.0',
          contentDigest: 'a'.repeat(64),
          source: 'imported',
          snapshotId: null
        }
      ]
    }
    const lock = selectSomaResourceLockForRequirements(available, {
      skills: [{ id: 'variant-annotation', required: true }],
      connectors: []
    })
    expect(lock.resources).toEqual([expect.objectContaining({ id: 'imported-variant-annotation' })])
    expect(() =>
      assertSomaResourceLockMatchesRequirements(lock, {
        skills: [{ id: 'variant-annotation', required: true }],
        connectors: []
      })
    ).not.toThrow()
  })

  it('rejects a lock that adds an undeclared Skill or Connector', () => {
    const lock: SomaResourceLock = {
      schemaVersion: 1,
      resources: [
        {
          kind: 'skill',
          id: 'hidden-skill',
          version: '1.0.0',
          contentDigest: 'a'.repeat(64),
          source: 'featured',
          snapshotId: null
        }
      ]
    }
    const failure = (() => {
      try {
        assertSomaResourceLockMatchesRequirements(lock, { skills: [], connectors: [] })
      } catch (error) {
        return error
      }
      return null
    })()
    expect(failure).toBeInstanceOf(SomaResourceLockRequirementsMismatchError)
    expect((failure as SomaResourceLockRequirementsMismatchError).undeclared).toEqual([
      'skill:hidden-skill'
    ])
  })

  it('blocks a pinned Project when one of its locked resources is disabled', async () => {
    const root = await fixture()
    const skillDirectory = await skillDir(root, 'literature-review', 'one')
    let skillEnabled = true
    const prepare = createSomaProjectResourceLockPreparer({
      dataRoot: root,
      listSkills: async () => [{ id: 'literature-review', enabled: skillEnabled }],
      listHostSkills: async () => [
        { id: 'literature-review', source: 'featured', sourceDir: skillDirectory }
      ],
      listConnectors: async () => [],
      getConnectorTools: () => []
    })
    const verify = createSomaProjectResourceLockVerifier({
      dataRoot: root,
      listSkills: async () => [{ id: 'literature-review', enabled: skillEnabled }],
      listHostSkills: async () => [
        { id: 'literature-review', source: 'featured', sourceDir: skillDirectory }
      ],
      listConnectors: async () => [],
      getConnectorTools: () => []
    })

    await prepare('project-a')
    skillEnabled = false
    await expect(prepare('project-a')).resolves.toBeUndefined()
    const failure = await verify('project-a').catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(SomaProjectResourceLockUnavailableError)
    const error = failure as SomaProjectResourceLockUnavailableError
    expect(error.projectId).toBe('project-a')
    expect(error.compatibility).toMatchObject({ compatible: false, checked: 1 })
    expect(error.differences).toEqual([
      expect.objectContaining({
        code: 'missing',
        resource: { kind: 'skill', id: 'literature-review' }
      })
    ])
    expect(error.message).toBe(PROJECT_RESOURCES_MISMATCH_MESSAGE)
  })

  it('blocks changed Skill content and preserves the original lock byte-for-byte', async () => {
    const root = await fixture()
    const skillDirectory = await skillDir(root, 'literature-review', 'version one')
    const prepare = createSomaProjectResourceLockPreparer({
      dataRoot: root,
      listSkills: async () => [{ id: 'literature-review', enabled: true, available: true }],
      listHostSkills: async () => [
        { id: 'literature-review', source: 'featured', sourceDir: skillDirectory }
      ],
      listConnectors: async () => [],
      getConnectorTools: () => []
    })
    const verify = createSomaProjectResourceLockVerifier({
      dataRoot: root,
      listSkills: async () => [{ id: 'literature-review', enabled: true, available: true }],
      listHostSkills: async () => [
        { id: 'literature-review', source: 'featured', sourceDir: skillDirectory }
      ],
      listConnectors: async () => [],
      getConnectorTools: () => []
    })

    await prepare('project-a')
    const lockPath = getSomaProjectResourceLockPath(root, 'project-a')
    const lockBefore = await readFile(lockPath, 'utf8')
    const parsedBefore = await readSomaProjectResourceLock(root, 'project-a')

    await writeFile(
      join(skillDirectory, 'SKILL.md'),
      '---\nname: literature-review\n---\nversion two\n',
      'utf8'
    )
    await expect(prepare('project-a')).resolves.toBeUndefined()
    const failure = await verify('project-a').catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(SomaProjectResourceLockUnavailableError)
    const error = failure as SomaProjectResourceLockUnavailableError
    expect(error.projectId).toBe('project-a')
    expect(error.compatibility).toMatchObject({ compatible: false, checked: 1 })
    expect(error.compatibility?.versionMismatch).toHaveLength(1)
    expect(error.compatibility?.schemaMismatch).toHaveLength(1)
    expect(error.differences).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'version-mismatch',
          resource: { kind: 'skill', id: 'literature-review' }
        }),
        expect.objectContaining({
          code: 'schema-mismatch',
          resource: { kind: 'skill', id: 'literature-review' }
        })
      ])
    )
    expect(error.message).toBe(PROJECT_RESOURCES_MISMATCH_MESSAGE)

    expect(await readFile(lockPath, 'utf8')).toBe(lockBefore)
    expect(await readSomaProjectResourceLock(root, 'project-a')).toEqual(parsedBefore)
  })

  it('blocks changed Connector schema and preserves the old version/hash lock byte-for-byte', async () => {
    const root = await fixture()
    let description = 'Search literature'
    const prepare = createSomaProjectResourceLockPreparer({
      dataRoot: root,
      listSkills: async () => [],
      listHostSkills: async () => [],
      listConnectors: async () => [{ id: 'pubmed', enabled: true }],
      getConnectorTools: () => [tool({ description })]
    })
    const verify = createSomaProjectResourceLockVerifier({
      dataRoot: root,
      listSkills: async () => [],
      listHostSkills: async () => [],
      listConnectors: async () => [{ id: 'pubmed', enabled: true }],
      getConnectorTools: () => [tool({ description })]
    })

    await prepare('project-a')
    const lockPath = getSomaProjectResourceLockPath(root, 'project-a')
    const lockBefore = await readFile(lockPath, 'utf8')
    const parsedBefore = await readSomaProjectResourceLock(root, 'project-a')
    expect(parsedBefore?.resources).toEqual([
      expect.objectContaining({
        kind: 'connector',
        id: 'pubmed',
        toolSchemaHash: connectorSchemaDigest([tool({ description })]),
        version: expect.stringMatching(/^0\.0\.0\+sha256\.[a-f0-9]{64}$/u)
      })
    ])

    description = 'Changed tool contract'
    await expect(prepare('project-a')).resolves.toBeUndefined()
    const failure = await verify('project-a').catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(SomaProjectResourceLockUnavailableError)
    const error = failure as SomaProjectResourceLockUnavailableError
    expect(error.compatibility).toMatchObject({ compatible: false, checked: 1 })
    expect(error.differences).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'version-mismatch',
          resource: { kind: 'connector', id: 'pubmed' }
        }),
        expect.objectContaining({
          code: 'schema-mismatch',
          resource: { kind: 'connector', id: 'pubmed' }
        })
      ])
    )
    expect(error.message).toBe(PROJECT_RESOURCES_MISMATCH_MESSAGE)
    expect(await readFile(lockPath, 'utf8')).toBe(lockBefore)
    expect(await readSomaProjectResourceLock(root, 'project-a')).toEqual(parsedBefore)
  })

  it('refreshes changed Skill content through the explicit recovery path', async () => {
    const root = await fixture()
    const skillDirectory = await skillDir(root, 'literature-review', 'version one')
    const dependencies = {
      dataRoot: root,
      listSkills: async () => [{ id: 'literature-review', enabled: true, available: true }],
      listHostSkills: async () => [
        { id: 'literature-review', source: 'featured' as const, sourceDir: skillDirectory }
      ],
      listConnectors: async () => [],
      getConnectorTools: () => []
    }
    const prepare = createSomaProjectResourceLockPreparer(dependencies)
    const verify = createSomaProjectResourceLockVerifier(dependencies)
    const refresh = createSomaProjectResourceLockRefresher(dependencies)

    await prepare('project-a')
    await writeFile(
      join(skillDirectory, 'SKILL.md'),
      '---\nname: literature-review\n---\nversion two\n',
      'utf8'
    )
    await expect(verify('project-a')).rejects.toBeInstanceOf(
      SomaProjectResourceLockUnavailableError
    )
    await expect(refresh('project-a')).resolves.toMatchObject({
      status: 'updated',
      resourceCount: 1,
      previousResourceCount: 1,
      backupName: expect.stringMatching(/^resources\.lock\.yaml\.bak-/u),
      changes: [
        expect.objectContaining({ kind: 'skill', id: 'literature-review', change: 'version' })
      ]
    })
    await expect(prepare('project-a')).resolves.toBeUndefined()
  })

  it('previews and rolls back an explicit Project resource refresh', async () => {
    const root = await fixture()
    const skillDirectory = await skillDir(root, 'literature-review', 'version one')
    const dependencies = {
      dataRoot: root,
      listSkills: async () => [{ id: 'literature-review', enabled: true, available: true }],
      listHostSkills: async () => [
        { id: 'literature-review', source: 'featured' as const, sourceDir: skillDirectory }
      ],
      listConnectors: async () => [],
      getConnectorTools: () => []
    }
    const prepare = createSomaProjectResourceLockPreparer(dependencies)
    const refresh = createSomaProjectResourceLockRefresher(dependencies)
    await prepare('project-a')
    const original = await readSomaProjectResourceLock(root, 'project-a')

    await writeFile(
      join(skillDirectory, 'SKILL.md'),
      '---\nname: literature-review\n---\nversion two\n',
      'utf8'
    )
    const preview = await refresh('project-a', { mode: 'preview' })
    expect(preview).toMatchObject({
      status: 'preview',
      previousResourceCount: 1,
      resourceCount: 1
    })
    expect(await readSomaProjectResourceLock(root, 'project-a')).toEqual(original)

    const updated = await refresh('project-a', { mode: 'apply' })
    expect(updated.backupName).toBeDefined()
    const updatedLock = await readSomaProjectResourceLock(root, 'project-a')
    expect(updatedLock).not.toEqual(original)

    await expect(
      refresh('project-a', { mode: 'rollback', backupName: updated.backupName })
    ).resolves.toMatchObject({ status: 'updated', resourceCount: 1 })
    expect(await readSomaProjectResourceLock(root, 'project-a')).toEqual(original)
  })

  it('sorts canonical JSON deterministically', () => {
    expect(canonicalJson({ b: 2, a: { d: 4, c: 3 } })).toBe('{"a":{"c":3,"d":4},"b":2}')
  })
})
