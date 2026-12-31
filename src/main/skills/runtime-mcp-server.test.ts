import { chmod, mkdtemp, mkdir, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterEach, describe, expect, it } from 'vitest'

import {
  LOAD_SKILL_TOOL_NAME,
  SEARCH_SKILLS_TOOL_NAME,
  SEARCH_RESOURCES_TOOL_NAME,
  SKILL_RUNTIME_ALLOWED_NAMES_ENV,
  SKILL_RUNTIME_ROOT_ENV,
  SUGGEST_RESOURCE_TOOL_NAME,
  createSkillRuntimeAcpServerConfig,
  createSkillRuntimeMcpServer,
  environmentFromProcess,
  loadSkillDocument,
  type SkillRuntimeMcpServerOptions
} from './runtime-mcp-server'

import { SkillRegistry } from '@aipoch/skills'
import { ClaudeCodeSkillMaterializer } from './materializer'

const roots: string[] = []

const seedProjection = async (name = 'fixture-review'): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), 'open-science-skill-runtime-'))
  roots.push(root)
  const skillDir = join(root, '.claude', 'skills', name)
  await mkdir(skillDir, { recursive: true })
  await writeFile(
    join(skillDir, 'SKILL.md'),
    `---\nname: ${name}\ndescription: Synthetic review fixture.\n---\n\n# Synthetic review fixture\n`
  )
  return root
}

const seedSkill = async (
  root: string,
  name: string,
  description: string,
  extraFrontmatter = ''
): Promise<void> => {
  const skillDir = join(root, '.claude', 'skills', name)
  await mkdir(skillDir, { recursive: true })
  await writeFile(
    join(skillDir, 'SKILL.md'),
    `---\nname: ${name}\ndescription: ${description}\n${extraFrontmatter}---\n\n# ${name}\n`
  )
}

const listRuntimeTools = async (
  root: string,
  allowedNames?: ReadonlySet<string>,
  options?: SkillRuntimeMcpServerOptions
): Promise<Awaited<ReturnType<Client['listTools']>>> => {
  const server = await createSkillRuntimeMcpServer({ root, allowedNames }, options)
  const client = new Client({ name: 'skill-runtime-test', version: '1.0.0' })
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)])
  try {
    return await client.listTools()
  } finally {
    await client.close()
    await server.close()
  }
}

const callRuntimeTool = async (
  root: string,
  name: string,
  args: Record<string, unknown>,
  allowedNames?: ReadonlySet<string>,
  options?: SkillRuntimeMcpServerOptions,
  inventory?: {
    installed: number
    enabled: number
    installedNames?: readonly string[]
    enabledNames?: readonly string[]
  }
): Promise<string> => {
  const server = await createSkillRuntimeMcpServer(
    {
      root,
      allowedNames,
      ...(inventory
        ? {
            deviceInventory: {
              installed: inventory.installed,
              enabled: inventory.enabled
            },
            ...(inventory.installedNames
              ? { installedNames: new Set(inventory.installedNames) }
              : {}),
            ...(inventory.enabledNames ? { enabledNames: new Set(inventory.enabledNames) } : {})
          }
        : {})
    },
    options
  )
  const client = new Client({ name: 'skill-runtime-test', version: '1.0.0' })
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)])
  try {
    return JSON.stringify(await client.callTool({ name, arguments: args }))
  } finally {
    await client.close()
    await server.close()
  }
}

const callRuntimeTools = async (
  root: string,
  calls: ReadonlyArray<{ name: string; args: Record<string, unknown> }>,
  options?: SkillRuntimeMcpServerOptions
): Promise<string[]> => {
  const server = await createSkillRuntimeMcpServer({ root }, options)
  const client = new Client({ name: 'skill-runtime-test', version: '1.0.0' })
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)])
  try {
    const results: string[] = []
    for (const call of calls) {
      results.push(JSON.stringify(await client.callTool({ name: call.name, arguments: call.args })))
    }
    return results
  } finally {
    await client.close()
    await server.close()
  }
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

describe('Skill runtime MCP loader', () => {
  it('carries the product inventory through the MCP process configuration', () => {
    const config = createSkillRuntimeAcpServerConfig({
      command: 'node',
      entryPath: '/app/main.js',
      root: resolve('resources/skills'),
      installedCount: 81,
      enabledCount: 48,
      installedNames: ['literature-review', 'disabled-review'],
      enabledNames: ['literature-review']
    })
    const environment = Object.fromEntries(
      ('env' in config ? (config.env ?? []) : []).map(({ name, value }) => [name, value])
    )

    const parsed = environmentFromProcess(environment)
    expect(parsed.deviceInventory).toEqual({ installed: 81, enabled: 48 })
    expect([...parsed.installedNames!]).toEqual(['literature-review', 'disabled-review'])
    expect([...parsed.enabledNames!]).toEqual(['literature-review'])
  })

  it('keeps resource recommendation tools unregistered while the switch is off', async () => {
    const root = await seedProjection()
    const tools = await listRuntimeTools(root, undefined, { resourceSuggestions: false })
    const names = tools.tools.map((tool) => tool.name)

    expect(names).toContain(SEARCH_SKILLS_TOOL_NAME)
    expect(names).not.toContain(SEARCH_RESOURCES_TOOL_NAME)
    expect(names).not.toContain(SUGGEST_RESOURCE_TOOL_NAME)
  })

  it('searches all resource types and enforces suggestion state when enabled', async () => {
    const root = await seedProjection()
    const options = { resourceSuggestions: true }

    const searchRaw = await callRuntimeTool(
      root,
      SEARCH_RESOURCES_TOOL_NAME,
      { query: 'PubMed', type: 'connector', limit: 5 },
      undefined,
      options
    )
    const searchEnvelope = JSON.parse(searchRaw) as { content: Array<{ text: string }> }
    const search = JSON.parse(searchEnvelope.content[0]!.text) as {
      results: Array<{ id: string; type: string; status: string; accessPath?: string }>
    }
    expect(search.results).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'pubmed', type: 'connector', status: 'not_connected' })
      ])
    )
    expect('fallback' in search).toBe(false)

    const databaseRaw = await callRuntimeTool(
      root,
      SEARCH_RESOURCES_TOOL_NAME,
      { query: 'SEER', type: 'database', limit: 5 },
      undefined,
      options
    )
    const databaseEnvelope = JSON.parse(databaseRaw) as { content: Array<{ text: string }> }
    const database = JSON.parse(databaseEnvelope.content[0]!.text) as {
      results: Array<{ id: string; accessPath?: string; status: string }>
    }
    expect(database.results[0]).toEqual(
      expect.objectContaining({ accessPath: 'application', status: 'needs_application' })
    )

    const [first, repeat, arrayInput] = await callRuntimeTools(
      root,
      [
        {
          name: SUGGEST_RESOURCE_TOOL_NAME,
          args: { type: 'connector', contextLabel: '文献检索', resourceId1: 'pubmed' }
        },
        {
          name: SUGGEST_RESOURCE_TOOL_NAME,
          args: { type: 'connector', contextLabel: 'again', resourceId1: 'pubmed' }
        },
        {
          name: SUGGEST_RESOURCE_TOOL_NAME,
          args: { type: 'connector', contextLabel: 'bad', resourceId1: ['pubmed'] }
        }
      ],
      options
    )
    const firstEnvelope = JSON.parse(first!) as { content: Array<{ text: string }> }
    expect(JSON.parse(firstEnvelope.content[0]!.text)).toEqual(
      expect.objectContaining({
        accepted: true,
        items: [expect.objectContaining({ id: 'pubmed' })]
      })
    )

    const repeatEnvelope = JSON.parse(repeat!) as { content: Array<{ text: string }> }
    expect(JSON.parse(repeatEnvelope.content[0]!.text)).toEqual({
      accepted: false,
      reason: 'already-suggested'
    })

    expect(arrayInput).toContain('"isError":true')
  })

  it('returns the authoritative catalog inventory without searching the filesystem', async () => {
    const root = await seedProjection('literature-review')
    const raw = await callRuntimeTool(
      root,
      SEARCH_RESOURCES_TOOL_NAME,
      {},
      new Set(['literature-review']),
      {
        resourceSuggestions: true
      },
      {
        installed: 81,
        enabled: 48,
        installedNames: ['literature-review', 'bio-variant-annotation'],
        enabledNames: ['literature-review']
      }
    )
    const envelope = JSON.parse(raw) as { content: Array<{ text: string }> }
    const payload = JSON.parse(envelope.content[0]!.text) as {
      catalog: {
        skills: { canonical: number; installed: number; enabled?: number }
        connectors: { discoverable: number }
        databases: { discoverable: number }
        specialists: { discoverable: number; preinstalled: number }
      }
    }

    expect(payload.catalog).toMatchObject({
      skills: { canonical: 1_060, installed: 81, enabled: 48 },
      connectors: { discoverable: 37 },
      databases: { discoverable: 248 },
      specialists: { discoverable: 38, preinstalled: 3 }
    })

    const installedSearchRaw = await callRuntimeTool(
      root,
      SEARCH_RESOURCES_TOOL_NAME,
      { query: '变异功能注释与转录本选择', type: 'skill', limit: 20 },
      new Set(['literature-review']),
      { resourceSuggestions: true },
      {
        installed: 81,
        enabled: 48,
        installedNames: ['literature-review', 'bio-variant-annotation'],
        enabledNames: ['literature-review']
      }
    )
    const installedSearchEnvelope = JSON.parse(installedSearchRaw) as {
      content: Array<{ text: string }>
    }
    const installedSearch = JSON.parse(installedSearchEnvelope.content[0]!.text) as {
      results: Array<{ id: string; status: string; statusHint?: string }>
    }
    expect(installedSearch.results).toContainEqual(
      expect.objectContaining({
        id: 'bio-variant-annotation',
        status: 'installed',
        statusHint: 'Installed but not enabled for the current Session.'
      })
    )
  })

  it('returns a fallback envelope for a zero-result resource query', async () => {
    const root = await seedProjection()
    const options = { resourceSuggestions: true }

    const raw = await callRuntimeTool(
      root,
      SEARCH_RESOURCES_TOOL_NAME,
      { query: '画火山图' },
      undefined,
      options
    )
    const envelope = JSON.parse(raw) as { content: Array<{ text: string }> }
    const payload = JSON.parse(envelope.content[0]!.text) as {
      results: Array<{ id: string; type: string }>
      fallback?: { reason: string; hint: string }
    }

    expect(payload.results.length).toBeGreaterThan(0)
    expect(payload.results.length).toBeLessThanOrEqual(3)
    expect(payload.fallback?.reason).toMatch(/^(starter|group)$/)
    expect(payload.fallback?.hint).toContain('No exact match')
    expect(payload.results.every(({ type }) => type === 'skill' || type === 'expert')).toBe(true)

    const typedRaw = await callRuntimeTool(
      root,
      SEARCH_RESOURCES_TOOL_NAME,
      { query: '画火山图', type: 'database' },
      undefined,
      options
    )
    const typedEnvelope = JSON.parse(typedRaw) as { content: Array<{ text: string }> }
    const typedPayload = JSON.parse(typedEnvelope.content[0]!.text) as {
      results: unknown[]
      fallback?: unknown
    }
    expect(typedPayload.results).toEqual([])
    expect('fallback' in typedPayload).toBe(false)
  })

  it.each([
    'self-awareness',
    'skill-creator',
    'customize',
    'env-management',
    'compute-env-setup',
    'remote-compute-ssh',
    'literature-review'
  ])('loads the bundled %s package by its public name through Codex MCP', async (name) => {
    const root = await mkdtemp(join(tmpdir(), 'bundled-codex-skill-'))
    roots.push(root)
    const skill = (await new SkillRegistry(resolve('resources/skills')).list()).find(
      (entry) => entry.name === name
    )
    expect(skill).toBeDefined()
    await new ClaudeCodeSkillMaterializer().sync(root, [skill!])
    const server = await createSkillRuntimeMcpServer({
      root,
      skillsDirectory: join(root, 'skills')
    })
    const client = new Client({ name: 'bundled-codex-loader-test', version: '1' })
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
    try {
      await server.connect(serverTransport)
      await client.connect(clientTransport)
      const result = await client.callTool({
        name: LOAD_SKILL_TOOL_NAME,
        arguments: { skill: name }
      })
      expect(result, JSON.stringify(result)).not.toHaveProperty('isError', true)
      expect(JSON.stringify(result.content)).toContain(`name: ${name}`)
      expect(
        JSON.stringify(
          await client.callTool({ name: SEARCH_SKILLS_TOOL_NAME, arguments: { query: name } })
        )
      ).toContain(name)
    } finally {
      await client.close()
      await server.close()
      // The real materializer makes package directories read-only on POSIX.
      const writable = async (directory: string): Promise<void> => {
        await chmod(directory, 0o755)
        for (const entry of await readdir(directory, { withFileTypes: true })) {
          if (entry.isDirectory()) await writable(join(directory, entry.name))
        }
      }
      await writable(root)
    }
  })

  it('rejects catalogs outside the runtime root and linked catalog directories', async () => {
    const root = await seedProjection()
    const outside = await seedProjection('outside-skill')
    await expect(
      loadSkillDocument(
        { root, skillsDirectory: join(outside, '.claude', 'skills') },
        'outside-skill'
      )
    ).rejects.toThrow()
    const linkedCatalog = join(root, 'skills')
    await symlink(
      join(outside, '.claude', 'skills'),
      linkedCatalog,
      process.platform === 'win32' ? 'junction' : 'dir'
    )
    await expect(
      loadSkillDocument({ root, skillsDirectory: linkedCatalog }, 'outside-skill')
    ).rejects.toThrow()
  })

  it('loads the Codex directory through the same scoped MCP boundary', async () => {
    const root = await seedProjection()
    const skillsDirectory = join(root, 'skills')
    await mkdir(join(skillsDirectory, 'mcp-genomes'), { recursive: true })
    await writeFile(
      join(skillsDirectory, 'mcp-genomes', 'SKILL.md'),
      '---\nname: mcp-genomes\ndescription: Query genomes.\n---\nGENOMES_BODY\n'
    )
    const environment = { root, skillsDirectory, allowedNames: new Set(['mcp-genomes']) }
    const server = await createSkillRuntimeMcpServer(environment)
    const client = new Client({ name: 'codex-loader-test', version: '1' })
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
    try {
      await server.connect(serverTransport)
      await client.connect(clientTransport)
      expect(
        JSON.stringify(
          await client.callTool({
            name: SEARCH_SKILLS_TOOL_NAME,
            arguments: { query: 'genomes' }
          })
        )
      ).toContain('mcp-genomes')
      expect(
        JSON.stringify(
          await client.callTool({ name: LOAD_SKILL_TOOL_NAME, arguments: { skill: 'mcp-genomes' } })
        )
      ).toContain('GENOMES_BODY')
      expect(
        await client.callTool({
          name: LOAD_SKILL_TOOL_NAME,
          arguments: { skill: 'fixture-review' }
        })
      ).toMatchObject({ isError: true })
      expect(
        await client.callTool({
          name: LOAD_SKILL_TOOL_NAME,
          arguments: { skill: '../fixture-review' }
        })
      ).toMatchObject({ isError: true })
    } finally {
      await client.close()
      await server.close()
    }
  })

  it('resolves a canonical Skill name from a namespaced Codex projection', async () => {
    const root = await seedProjection()
    const skillsDirectory = join(root, 'skills')
    const canonicalName = 'crypto-research-design'
    const projectedDirectory = 'os-personal-crypto-research-design'
    await mkdir(join(skillsDirectory, projectedDirectory), { recursive: true })
    await writeFile(
      join(skillsDirectory, projectedDirectory, 'SKILL.md'),
      `---\nname: ${canonicalName}\ndescription: Imported research design.\n---\nCANONICAL_BODY\n`
    )

    const server = await createSkillRuntimeMcpServer({
      root,
      skillsDirectory,
      allowedNames: new Set([canonicalName])
    })
    const client = new Client({ name: 'codex-namespaced-loader-test', version: '1' })
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
    try {
      await server.connect(serverTransport)
      await client.connect(clientTransport)
      expect(
        JSON.stringify(
          await client.callTool({
            name: SEARCH_SKILLS_TOOL_NAME,
            arguments: { query: canonicalName }
          })
        )
      ).toContain(canonicalName)
      expect(
        JSON.stringify(
          await client.callTool({
            name: LOAD_SKILL_TOOL_NAME,
            arguments: { skill: canonicalName }
          })
        )
      ).toContain('CANONICAL_BODY')
    } finally {
      await client.close()
      await server.close()
    }
  })
  it('searches projected Skills without embedding their catalog in the loader schema', async () => {
    const root = await seedProjection('fixture-data-summary')
    await seedSkill(root, 'fixture-diagram-renderer', 'Render synthetic diagrams for tests.')

    const tools = await listRuntimeTools(root)
    const loader = tools.tools.find((tool) => tool.name === LOAD_SKILL_TOOL_NAME)
    const inputSchema = JSON.stringify(loader?.inputSchema)
    const search = await callRuntimeTool(root, SEARCH_SKILLS_TOOL_NAME, { query: 'diagrams' })

    expect(inputSchema).not.toContain('fixture-data-summary')
    expect(inputSchema).not.toContain('fixture-diagram-renderer')
    expect(search).toContain('fixture-diagram-renderer')
    expect(search).toContain('Render synthetic diagrams for tests.')
    expect(inputSchema).not.toContain(root)
    expect(inputSchema).not.toContain('open-science')
    expect(inputSchema).not.toContain('os-')
    expect(inputSchema).not.toContain('imported')
    expect(inputSchema).not.toContain('personal')
  })

  it('finds every matching Skill through search instead of schema constants', async () => {
    const root = await seedProjection('catalog-skill-000')
    await Promise.all(
      Array.from({ length: 39 }, (_, index) =>
        seedSkill(
          root,
          `catalog-skill-${String(index + 1).padStart(3, '0')}`,
          `Selection metadata ${index + 1} ${'x'.repeat(80)}`
        )
      )
    )

    const tools = await listRuntimeTools(root)
    const loader = tools.tools.find((tool) => tool.name === LOAD_SKILL_TOOL_NAME)
    const inputSchema = JSON.stringify(loader?.inputSchema)
    const search = await callRuntimeTool(root, SEARCH_SKILLS_TOOL_NAME, {
      query: 'catalog-skill-039'
    })

    expect(loader?.description?.length).toBeLessThan(2_048)
    expect(loader?.description).not.toContain('catalog-skill-000')
    expect(loader?.description).not.toContain('catalog-skill-039')
    expect(inputSchema).not.toContain('catalog-skill-000')
    expect(inputSchema).not.toContain('catalog-skill-039')
    expect(search).toContain('catalog-skill-039')
    expect(search).toContain('Selection metadata 39')
  })

  it('discovers a valid Skill whose frontmatter extends beyond one read chunk', async () => {
    const root = await seedProjection('base-skill')
    const name = 'long-frontmatter'
    const skillDir = join(root, '.claude', 'skills', name)
    await mkdir(skillDir)
    await writeFile(
      join(skillDir, 'SKILL.md'),
      `---\nname: ${name}\n${'# catalog metadata padding\n'.repeat(3_000)}description: Long frontmatter remains discoverable.\n---\n\n# Long\n`
    )

    const search = await callRuntimeTool(root, SEARCH_SKILLS_TOOL_NAME, { query: 'frontmatter' })

    expect(search).toContain('long-frontmatter')
    expect(search).toContain('Long frontmatter remains discoverable.')
  })

  it('advertises only the exact Specialist Skill scope', async () => {
    const root = await seedProjection('fixture-review')
    await seedSkill(root, 'fixture-data-summary', 'Summarize synthetic tabular test data.')

    const allowedNames = new Set(['fixture-data-summary'])
    const tools = await listRuntimeTools(root, allowedNames)
    const inputSchema = JSON.stringify(
      tools.tools.find((tool) => tool.name === LOAD_SKILL_TOOL_NAME)?.inputSchema
    )
    const search = await callRuntimeTool(
      root,
      SEARCH_SKILLS_TOOL_NAME,
      { query: 'fixture' },
      allowedNames
    )

    expect(search).toContain('fixture-data-summary')
    expect(search).toContain('Summarize synthetic tabular test data.')
    expect(inputSchema).not.toContain('fixture-review')
    expect(search).not.toContain('fixture-review')
    expect(search).not.toContain('Synthetic review fixture.')
  })

  it('does not advertise model-disabled or invalid projected packages', async () => {
    const root = await seedProjection('visible-skill')
    await seedSkill(
      root,
      'explicit-only',
      'Use only through an explicit invocation.',
      'disable-model-invocation: true\n'
    )
    const mismatchedDir = join(root, '.claude', 'skills', 'mismatched-skill')
    await mkdir(mismatchedDir)
    await writeFile(
      join(mismatchedDir, 'SKILL.md'),
      '---\nname: another-name\ndescription: Must stay hidden.\n---\n'
    )
    const outside = await mkdtemp(join(tmpdir(), 'open-science-skill-runtime-catalog-outside-'))
    roots.push(outside)
    await writeFile(
      join(outside, 'SKILL.md'),
      '---\nname: linked-skill\ndescription: Must stay hidden too.\n---\n'
    )
    await symlink(
      outside,
      join(root, '.claude', 'skills', 'linked-skill'),
      process.platform === 'win32' ? 'junction' : 'dir'
    )

    const search = await callRuntimeTool(root, SEARCH_SKILLS_TOOL_NAME, { query: 'visible' })

    expect(search).toContain('visible-skill')
    expect(search).not.toContain('explicit-only')
    expect(search).not.toContain('mismatched-skill')
    expect(search).not.toContain('another-name')
    expect(search).not.toContain('linked-skill')
    expect(search).not.toContain('Must stay hidden')
  })

  it('bounds discovery metadata while keeping omitted Skills explicitly invocable', async () => {
    const root = await seedProjection('base-skill')
    await Promise.all(
      Array.from({ length: 260 }, (_, index) =>
        seedSkill(
          root,
          `catalog-skill-${String(index).padStart(3, '0')}`,
          `Catalog entry ${index}.`
        )
      )
    )

    const tools = await listRuntimeTools(root)
    const loader = tools.tools.find((tool) => tool.name === LOAD_SKILL_TOOL_NAME)
    const inputSchema = JSON.stringify(loader?.inputSchema)

    expect(Buffer.byteLength(loader?.description ?? '', 'utf8')).toBeLessThan(2_048)
    expect(Buffer.byteLength(inputSchema, 'utf8')).toBeLessThanOrEqual(2 * 1024)
    expect(inputSchema).not.toContain('catalog-skill-259')
    const search = await callRuntimeTool(root, SEARCH_SKILLS_TOOL_NAME, {
      query: 'catalog-skill-259'
    })
    expect(search).toContain('catalog-skill-259')
    await expect(loadSkillDocument({ root }, 'catalog-skill-259')).resolves.toContain(
      '# catalog-skill-259'
    )
  })

  it('loads a canonical Skill with its readable projected base directory', async () => {
    const root = await seedProjection()

    await expect(loadSkillDocument({ root }, 'fixture-review')).resolves.toBe(
      `Base directory for this skill: ${join(root, '.claude', 'skills', 'fixture-review')}\n\n` +
        '---\nname: fixture-review\ndescription: Synthetic review fixture.\n---\n\n# Synthetic review fixture\n'
    )
  })

  it('enforces an exact Specialist allowlist', async () => {
    const root = await seedProjection()

    await expect(
      loadSkillDocument({ root, allowedNames: new Set(['different-skill']) }, 'fixture-review')
    ).rejects.toThrow(
      'Skill "fixture-review" is installed but not enabled for this session. Enable it for the Main Agent or add it to the active Specialist\'s capabilities, then retry.'
    )
    await expect(
      loadSkillDocument({ root, allowedNames: new Set(['different-skill']) }, 'missing-skill')
    ).rejects.toThrow(
      'Skill "missing-skill" is unavailable in this session. It may be disabled, not installed, or outside the active Specialist\'s selected capabilities.'
    )
  })

  it('applies native Skill argument placeholders without executing them', async () => {
    const root = await seedProjection('argument-skill')
    const documentPath = join(root, '.claude', 'skills', 'argument-skill', 'SKILL.md')
    await writeFile(
      documentPath,
      [
        '---',
        'name: argument-skill',
        'description: Arguments.',
        'arguments: [target, format]',
        '---',
        '',
        'all=$ARGUMENTS indexed=$ARGUMENTS[0] first=$0 second=$1',
        'named=$target/$format dir=${CLAUDE_SKILL_DIR}'
      ].join('\n')
    )

    const loaded = await loadSkillDocument({ root }, 'argument-skill', 'hello "two words"')

    expect(loaded).toContain(
      `all=hello "two words" indexed=hello first=hello second=two words\n` +
        `named=hello/two words dir=${join(root, '.claude', 'skills', 'argument-skill')}`
    )
    expect(loaded).not.toContain('\n\nARGUMENTS:')
  })

  it('appends arguments when a Skill document has no argument placeholder', async () => {
    const root = await seedProjection('plain-skill')

    await expect(loadSkillDocument({ root }, 'plain-skill', 'requested target')).resolves.toMatch(
      /# Synthetic review fixture\n\nARGUMENTS: requested target$/
    )
  })

  it('rejects traversal and symbolic-link packages', async () => {
    const root = await seedProjection()
    await expect(loadSkillDocument({ root }, '../fixture-review')).rejects.toThrow('Unknown skill')

    const outside = await mkdtemp(join(tmpdir(), 'open-science-skill-runtime-outside-'))
    roots.push(outside)
    await writeFile(join(outside, 'SKILL.md'), 'outside')
    const linkedName = 'linked-skill'
    await symlink(
      outside,
      join(root, '.claude', 'skills', linkedName),
      process.platform === 'win32' ? 'junction' : 'dir'
    )
    await expect(loadSkillDocument({ root }, linkedName)).rejects.toThrow(
      'Unknown skill: linked-skill'
    )
  })

  it('clips search descriptions to the model-facing result budget', async () => {
    const root = await mkdtemp(join(tmpdir(), 'open-science-skill-runtime-'))
    roots.push(root)
    const longDescription = 'x'.repeat(400)
    await seedSkill(root, 'long-description', longDescription)
    await seedSkill(root, 'short-description', 'Short catalog entry.')

    const search = await callRuntimeTool(root, SEARCH_SKILLS_TOOL_NAME, { query: 'description' })

    expect(search).toContain('Short catalog entry.')
    expect(search).toContain('x'.repeat(159))
    expect(search).not.toContain('x'.repeat(160))
    expect(search).toContain('…')
  })

  it('parses a process environment without exposing additional state', () => {
    expect(
      environmentFromProcess({
        [SKILL_RUNTIME_ROOT_ENV]: '/runtime/revision',
        [SKILL_RUNTIME_ALLOWED_NAMES_ENV]: '["literature-review"]'
      })
    ).toEqual({ root: '/runtime/revision', allowedNames: new Set(['literature-review']) })
  })
})
