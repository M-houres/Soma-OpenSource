import { describe, expect, it } from 'vitest'

import {
  compareSomaResourceLock,
  parseSomaResourceLock,
  parseSomaResourceLockYaml,
  safeParseSomaResourceLock,
  safeParseSomaResourceLockYaml,
  serializeSomaResourceLock,
  SOMA_RESOURCE_LOCK_MAX_UNKNOWN_BYTES_PER_OBJECT,
  SOMA_RESOURCE_LOCK_MAX_UNKNOWN_DEPTH,
  SOMA_RESOURCE_LOCK_MAX_UNKNOWN_FIELDS_PER_OBJECT,
  SOMA_RESOURCE_LOCK_MAX_YAML_BYTES
} from './soma-resource-lock'

const DIGEST_A = 'a'.repeat(64)
const DIGEST_B = 'b'.repeat(64)
const DIGEST_C = 'c'.repeat(64)

type Entry = Record<string, unknown>

const skill = (overrides: Entry = {}): Entry => ({
  kind: 'skill',
  id: 'skill-alpha',
  version: '1.0.0',
  contentDigest: DIGEST_A,
  source: 'featured',
  snapshotId: 'snapshot-1',
  ...overrides
})

const connector = (overrides: Entry = {}): Entry => ({
  kind: 'connector',
  id: 'connector-alpha',
  version: '1.0.0',
  toolSchemaHash: DIGEST_A,
  ...overrides
})

const specialist = (overrides: Entry = {}): Entry => ({
  kind: 'specialist',
  id: 'specialist-alpha',
  version: '1.0.0',
  contentDigest: DIGEST_A,
  ...overrides
})

const native = (overrides: Entry = {}): Entry => ({
  kind: 'native',
  id: 'native-alpha',
  version: '1.0.0',
  contentDigest: DIGEST_A,
  target: 'win32-x64',
  ...overrides
})

const notebook = (overrides: Entry = {}): Entry => ({
  kind: 'notebook',
  id: 'notebook-alpha',
  version: '1.0.0',
  contentDigest: DIGEST_A,
  target: 'python',
  ...overrides
})

const makeLock = (resources: readonly Entry[], extras: Entry = {}): Entry => ({
  schemaVersion: 1,
  resources,
  ...extras
})

const extras = (count: number, value: unknown = 1): Entry =>
  Object.fromEntries(Array.from({ length: count }, (_, index) => [`x${index}`, value]))

describe('resources.lock.yaml schema', () => {
  it('parses all supported resource kinds', () => {
    const parsed = parseSomaResourceLock(
      makeLock([
        skill({ snapshotId: null, source: 'personal' }),
        connector(),
        specialist(),
        native({ target: 'darwin-arm64' }),
        notebook({ target: 'r' })
      ])
    )

    expect(parsed.resources.map((entry) => entry.kind)).toEqual([
      'skill',
      'connector',
      'specialist',
      'native',
      'notebook'
    ])
    expect(parsed.resources[0]).toMatchObject({
      kind: 'skill',
      id: 'skill-alpha',
      source: 'personal',
      snapshotId: null
    })
    expect(parsed.resources[3]).toMatchObject({ kind: 'native', target: 'darwin-arm64' })
    expect(parsed.resources[4]).toMatchObject({ kind: 'notebook', target: 'r' })
  })

  it('reports missing required fields with a schema issue', () => {
    const missing = skill()
    delete missing.contentDigest

    const result = safeParseSomaResourceLock(makeLock([missing]))

    expect(result.ok).toBe(false)
    if (result.ok) throw new Error('Expected a schema failure')
    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'invalid-schema',
          path: ['resources', 0, 'contentDigest']
        })
      ])
    )
  })

  it.each([
    ['resource id', skill({ id: 'Skill_Alpha' })],
    ['semantic version', skill({ version: 'v1.0.0' })],
    ['content digest', skill({ contentDigest: DIGEST_A.toUpperCase() })],
    ['skill source', skill({ source: 'builtin' })],
    ['snapshot id', skill({ snapshotId: '' })],
    ['connector schema hash', connector({ toolSchemaHash: 'abc' })],
    ['native target', native({ target: 'Mac OS' })],
    ['notebook target', notebook({ target: 'python/3.12' })]
  ])('rejects an invalid %s', (_label, entry) => {
    const result = safeParseSomaResourceLock(makeLock([entry]))
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.issues.some((candidate) => candidate.code === 'invalid-schema')).toBe(true)
    }
  })

  it('rejects an unsupported schema version', () => {
    const result = safeParseSomaResourceLock(makeLock([skill()], { schemaVersion: 2 }))
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.issues[0]).toMatchObject({
        code: 'invalid-schema',
        path: ['schemaVersion']
      })
    }
  })

  it('pins case identity, exact runtimes, dependency hashes and model policy', () => {
    const parsed = parseSomaResourceLock(
      makeLock([], {
        caseId: 'case-alpha-001',
        caseVersion: '1.0.0',
        resourceRationale: 'Scripts do not call Soma Skills or Connectors.',
        runtimes: [
          {
            name: 'python',
            version: '3.10.11',
            target: 'windows-x64',
            dependencyLock: { path: 'requirements.txt', sha256: DIGEST_A }
          }
        ],
        modelPolicy: {
          executionDependency: false,
          rationale: 'The deterministic result is produced by locked scripts only.'
        }
      })
    )

    expect(parsed).toMatchObject({
      caseId: 'case-alpha-001',
      caseVersion: '1.0.0',
      resourceRationale: 'Scripts do not call Soma Skills or Connectors.',
      runtimes: [
        {
          name: 'python',
          version: '3.10.11',
          target: 'windows-x64',
          dependencyLock: { path: 'requirements.txt', sha256: DIGEST_A }
        }
      ],
      modelPolicy: {
        executionDependency: false,
        rationale: 'The deterministic result is produced by locked scripts only.'
      }
    })
    expect(parseSomaResourceLockYaml(serializeSomaResourceLock(parsed))).toEqual(parsed)
  })

  it.each([
    [
      'non-exact runtime version',
      { runtimes: [{ name: 'node', version: '>=20', target: 'windows-x64' }] }
    ],
    [
      'unsafe dependency path',
      {
        runtimes: [
          {
            name: 'python',
            version: '3.10.11',
            target: 'windows-x64',
            dependencyLock: { path: '../requirements.txt', sha256: DIGEST_A }
          }
        ]
      }
    ],
    ['missing model rationale', { modelPolicy: { executionDependency: false, rationale: '' } }]
  ])('rejects %s', (_label, extrasValue) => {
    const result = safeParseSomaResourceLock(makeLock([], extrasValue))
    expect(result.ok).toBe(false)
  })

  it('rejects duplicate kind/id pairs but allows the same id across kinds', () => {
    const duplicate = safeParseSomaResourceLock(makeLock([skill(), skill()]))
    expect(duplicate.ok).toBe(false)
    if (!duplicate.ok) {
      expect(duplicate.issues).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            code: 'duplicate-resource',
            path: ['resources', 1]
          })
        ])
      )
    }

    const sameIdDifferentKinds = safeParseSomaResourceLock(
      makeLock([skill({ id: 'shared' }), connector({ id: 'shared' })])
    )
    expect(sameIdDifferentKinds.ok).toBe(true)
  })
})

describe('resources.lock.yaml YAML parsing', () => {
  it('round-trips deterministic YAML', () => {
    const parsed = parseSomaResourceLock(
      makeLock([notebook(), skill(), connector(), native(), specialist()])
    )

    const serialized = serializeSomaResourceLock(parsed)

    expect(parseSomaResourceLockYaml(serialized)).toEqual(parsed)
    expect(serializeSomaResourceLock(parseSomaResourceLockYaml(serialized))).toBe(serialized)
  })

  it('rejects duplicate YAML mapping keys', () => {
    const yaml = [
      'schemaVersion: 1',
      'resources:',
      '  - kind: skill',
      '    id: skill-alpha',
      '    id: skill-beta',
      '    version: 1.0.0',
      `    contentDigest: ${DIGEST_A}`,
      '    source: featured',
      '    snapshotId: snapshot-1'
    ].join('\n')

    const result = safeParseSomaResourceLockYaml(yaml)

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.issues).toEqual(
        expect.arrayContaining([expect.objectContaining({ code: 'invalid-yaml' })])
      )
    }
  })

  it('rejects duplicate resources after YAML decoding', () => {
    const result = safeParseSomaResourceLockYaml(JSON.stringify(makeLock([skill(), skill()])))

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.issues).toEqual(
        expect.arrayContaining([expect.objectContaining({ code: 'duplicate-resource' })])
      )
    }
  })

  it('rejects oversized YAML before parsing', () => {
    const result = safeParseSomaResourceLockYaml('x'.repeat(SOMA_RESOURCE_LOCK_MAX_YAML_BYTES + 1))

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.issues[0]).toMatchObject({ code: 'unbounded-extension', path: [] })
    }
  })
})

describe('bounded unknown fields', () => {
  it('preserves unknown fields, sorts them recursively, and ignores input order', () => {
    const first = makeLock(
      [
        {
          ...skill(),
          xSkill: { z: 'last', a: [{ z: 1, a: 2 }] }
        },
        connector(),
        specialist()
      ],
      { xRoot: { z: 1, a: 2 } }
    )
    const parsed = parseSomaResourceLock(first)
    const root = parsed as unknown as Entry
    const parsedSkill = parsed.resources[0] as unknown as Entry
    const xSkill = parsedSkill.xSkill as Entry
    const nested = (xSkill.a as Entry[])[0]

    expect(root.xRoot).toEqual({ a: 2, z: 1 })
    expect(Object.keys(xSkill)).toEqual(['a', 'z'])
    expect(Object.keys(nested)).toEqual(['a', 'z'])

    const serialized = serializeSomaResourceLock(parsed)
    expect(parseSomaResourceLockYaml(serialized)).toEqual(parsed)

    const reversed = makeLock(
      [
        specialist(),
        connector(),
        {
          ...skill(),
          xSkill: { a: [{ a: 2, z: 1 }], z: 'last' }
        }
      ],
      { xRoot: { a: 2, z: 1 } }
    )
    expect(serializeSomaResourceLock(parseSomaResourceLock(reversed))).toBe(serialized)
  })

  it('allows the per-object field limit and rejects one more', () => {
    const atLimit = safeParseSomaResourceLock(
      makeLock([{ ...skill(), ...extras(SOMA_RESOURCE_LOCK_MAX_UNKNOWN_FIELDS_PER_OBJECT) }])
    )
    expect(atLimit.ok).toBe(true)

    const overLimit = safeParseSomaResourceLock(
      makeLock([{ ...skill(), ...extras(SOMA_RESOURCE_LOCK_MAX_UNKNOWN_FIELDS_PER_OBJECT + 1) }])
    )
    expect(overLimit.ok).toBe(false)
    if (!overLimit.ok) {
      expect(overLimit.issues[0]).toMatchObject({ code: 'unbounded-extension' })
    }
  })

  it('rejects excessive total unknown fields', () => {
    const resources = Array.from({ length: 5 }, (_, index) => ({
      ...skill({ id: `skill-${index}` }),
      ...extras(13)
    }))

    const result = safeParseSomaResourceLock(makeLock(resources))

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.issues[0]).toMatchObject({
        code: 'unbounded-extension',
        message: expect.stringContaining('in total')
      })
    }
  })

  it('rejects excessive unknown nesting', () => {
    let nested: unknown = 'leaf'
    for (let index = 0; index <= SOMA_RESOURCE_LOCK_MAX_UNKNOWN_DEPTH + 1; index += 1) {
      nested = { x: nested }
    }

    const result = safeParseSomaResourceLock(makeLock([{ ...skill(), xDeep: nested }]))

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.issues[0]).toMatchObject({
        code: 'unbounded-extension',
        message: expect.stringContaining('too deep')
      })
    }
  })

  it('rejects oversized per-object and total unknown payloads', () => {
    const perObject = safeParseSomaResourceLock(
      makeLock([
        {
          ...skill(),
          xHuge: 'z'.repeat(SOMA_RESOURCE_LOCK_MAX_UNKNOWN_BYTES_PER_OBJECT)
        }
      ])
    )
    expect(perObject.ok).toBe(false)

    const total = safeParseSomaResourceLock(
      makeLock(
        Array.from({ length: 5 }, (_, index) => ({
          ...skill({ id: `skill-${index}` }),
          xPayload: 'z'.repeat(3500)
        }))
      )
    )
    expect(total.ok).toBe(false)
    if (!total.ok) {
      expect(total.issues[0]).toMatchObject({
        code: 'unbounded-extension',
        message: expect.stringContaining('in total')
      })
    }
  })

  it('rejects unsafe keys and non-JSON extension values', () => {
    const unsafeEntry = skill()
    Object.defineProperty(unsafeEntry, '__proto__', {
      value: 'polluted',
      enumerable: true,
      configurable: true,
      writable: true
    })

    const unsafe = safeParseSomaResourceLock(makeLock([unsafeEntry]))
    expect(unsafe.ok).toBe(false)
    if (!unsafe.ok) {
      expect(unsafe.issues[0]).toMatchObject({ code: 'unbounded-extension' })
    }

    const unsupported = safeParseSomaResourceLock(
      makeLock([{ ...skill(), xFunction: () => 'not JSON' }])
    )
    expect(unsupported.ok).toBe(false)
  })
})

describe('project lock compatibility', () => {
  const project = parseSomaResourceLock(
    makeLock([
      skill({ id: 'skill-a', version: '1.0.0', contentDigest: DIGEST_A }),
      connector({ id: 'connector-a', toolSchemaHash: DIGEST_A }),
      specialist({ id: 'specialist-a', contentDigest: DIGEST_A }),
      native({ id: 'native-a', contentDigest: DIGEST_A, target: 'win32-x64' }),
      notebook({ id: 'notebook-a', contentDigest: DIGEST_A, target: 'python' })
    ])
  )

  it('reports a fully compatible catalog and ignores extra resources', () => {
    const available = parseSomaResourceLock(
      makeLock([
        skill({ id: 'skill-extra', version: '2.0.0', contentDigest: DIGEST_C }),
        ...project.resources
      ])
    )

    expect(compareSomaResourceLock(project, available)).toEqual({
      compatible: true,
      missing: [],
      versionMismatch: [],
      schemaMismatch: [],
      matched: project.resources,
      checked: 5
    })
  })

  it('reports missing, version, and schema mismatches independently', () => {
    const available = parseSomaResourceLock(
      makeLock([
        skill({ id: 'skill-a', version: '1.1.0', contentDigest: DIGEST_A }),
        connector({ id: 'connector-a', toolSchemaHash: DIGEST_B }),
        native({ id: 'native-a', contentDigest: DIGEST_A, target: 'win32-x64' }),
        notebook({ id: 'notebook-a', contentDigest: DIGEST_A, target: 'r' }),
        skill({ id: 'skill-extra', version: '1.0.0', contentDigest: DIGEST_C })
      ])
    )

    const result = compareSomaResourceLock(project, available)

    expect(result.compatible).toBe(false)
    expect(result.checked).toBe(5)
    expect(result.missing.map((entry) => entry.id)).toEqual(['specialist-a'])
    expect(result.versionMismatch.map(({ locked }) => locked.id)).toEqual(['skill-a'])
    expect(result.schemaMismatch.map(({ locked }) => locked.id)).toEqual([
      'connector-a',
      'notebook-a'
    ])
    expect(result.matched.map((entry) => entry.id)).toEqual(['native-a'])
  })

  it('accepts resource arrays as catalogs', () => {
    expect(compareSomaResourceLock(project.resources, project.resources)).toMatchObject({
      compatible: true,
      checked: 5
    })
  })

  it('matches Skill source prefixes and retired rename aliases without weakening content checks', () => {
    const legacy = parseSomaResourceLock(
      makeLock([
        skill({
          id: 'codar-genomics-skill-8dae37d175c2',
          version: '1.0.0',
          contentDigest: DIGEST_A
        }),
        skill({
          id: 'imported-variant-annotation',
          version: '1.0.0',
          contentDigest: DIGEST_B
        })
      ])
    )
    const current = parseSomaResourceLock(
      makeLock([
        skill({
          id: 'data-genome-browser-tracks',
          version: '1.0.0',
          contentDigest: DIGEST_A
        }),
        skill({
          id: 'variant-annotation',
          version: '1.0.0',
          contentDigest: DIGEST_B
        })
      ])
    )

    expect(compareSomaResourceLock(legacy, current)).toMatchObject({
      compatible: true,
      checked: 2
    })

    const changed = parseSomaResourceLock(
      makeLock([
        skill({
          id: 'data-genome-browser-tracks',
          version: '1.0.0',
          contentDigest: DIGEST_C
        }),
        skill({
          id: 'variant-annotation',
          version: '1.0.0',
          contentDigest: DIGEST_B
        })
      ])
    )
    expect(compareSomaResourceLock(legacy, changed)).toMatchObject({
      compatible: false,
      versionMismatch: [],
      schemaMismatch: [
        expect.objectContaining({
          locked: expect.objectContaining({ id: 'codar-genomics-skill-8dae37d175c2' })
        })
      ]
    })
  })
})
