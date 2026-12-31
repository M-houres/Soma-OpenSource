import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { CONNECTOR_CATALOG } from './catalog'
import {
  getConnectorTools,
  getDescriptor,
  validateToolArguments,
  ALL_CONNECTOR_IDS
} from './registry'
import { renderSkillDoc } from './skill-doc'

describe('builtin registry host integration', () => {
  it('keeps connector implementations off the module startup path', () => {
    const source = readFileSync(new URL('./registry.ts', import.meta.url), 'utf8')
    const buildIndex = source.indexOf('const buildBuiltinConnectorRegistry')
    const firstBuiltinRequire = source.indexOf(
      "requireBuiltin('@aipoch/connector-builtins/encori')"
    )

    expect(source).not.toContain("from '@aipoch/connector-builtins")
    expect(source).not.toContain('from "@aipoch/connector-builtins')
    expect(firstBuiltinRequire).toBeGreaterThan(buildIndex)
    expect(source).toContain('loadedRegistry ??= buildBuiltinConnectorRegistry()')
  })

  it('retains application recovery guidance around package schema errors', () => {
    const tool = getDescriptor('chembl', 'get_assay')!
    expect(() => validateToolArguments(tool, {})).toThrow(
      new Error(
        'connector call rejected: invalid_arguments. Invalid tool arguments for chembl/get_assay: field "assay_chembl_id" is required. Correct the arguments to match the Input schema in the loaded mcp-chembl Skill, then retry the same method once. Do not retry unchanged or bypass host.mcp.'
      )
    )
    expect(() => validateToolArguments({ ...tool }, {})).toThrow(
      new Error('unregistered tool descriptor: chembl/get_assay')
    )
  })

  it('registers every configured builtin exactly once', () => {
    expect([...ALL_CONNECTOR_IDS].sort()).toEqual(CONNECTOR_CATALOG.map((entry) => entry.id).sort())
    const tools = ALL_CONNECTOR_IDS.flatMap(getConnectorTools)
    expect(new Set(tools.map((tool) => `${tool.connector}/${tool.id}`)).size).toBe(tools.length)
  })
  it('applies wider time budgets to slow public database connectors', () => {
    for (const [connector, requestTimeoutMs] of [
      ['chembl', 60_000],
      ['cancer-models', 60_000],
      ['pubmed', 60_000],
      ['biomart', 60_000],
      ['genes', 45_000],
      ['literature', 45_000]
    ] as const) {
      const tools = getConnectorTools(connector)
      expect(tools.length).toBeGreaterThan(0)
      for (const tool of tools) {
        expect(tool.requestTimeoutMs).toBe(requestTimeoutMs)
        expect(tool.retryTimeouts).toBe(true)
        expect(tool.totalTimeoutMs).toBeGreaterThanOrEqual(30_000)
      }
    }
    expect(getDescriptor('chembl', 'compound_search')!.totalTimeoutMs).toBe(240_000)
    expect(getDescriptor('cancer-models', 'cbioportal_get_study')!.totalTimeoutMs).toBe(240_000)
    expect(getDescriptor('pubmed', 'get_full_text_article')!.totalTimeoutMs).toBe(180_000)
    expect(getDescriptor('genes', 'query_genes')!.totalTimeoutMs).toBe(150_000)
    // Explicit per-tool deadlines remain authoritative when a connector also has a broad profile.
    expect(getDescriptor('genes', 'list_enrichr_libraries')!.totalTimeoutMs).toBe(30_000)
    expect(
      getConnectorTools('clinical-trials').every(
        (tool) => tool.requestTimeoutMs === undefined && tool.retryTimeouts === undefined
      )
    ).toBe(true)
  })
  it.each(CONNECTOR_CATALOG)(
    'projects $id public contracts into the application Skill',
    (connector) => {
      const doc = renderSkillDoc(connector.id)
      expect(doc).toContain(`name: mcp-${connector.id}`)
      for (const tool of getConnectorTools(connector.id)) {
        expect(doc).toContain(`### ${tool.id}`)
        expect(doc).toContain(tool.description)
        expect(doc).toContain(tool.returns)
        expect(doc).toContain(JSON.stringify(tool.exampleArgs))
        expect(doc).toContain(JSON.stringify(tool.input))
      }
    }
  )
})

it('adds the preview capability only in the application registry', async () => {
  const { MOLECULE_TOOLS } = await import('@aipoch/connector-builtins/molecule')
  expect(MOLECULE_TOOLS.map((tool) => tool.id)).toEqual(['render_molecule'])
  expect(getConnectorTools('molecule').map((tool) => tool.id)).toEqual([
    'render_molecule',
    'preview_molecule'
  ])
  const doc = renderSkillDoc('molecule')
  expect(doc).toContain('write_artifact_file')
  expect(doc).toContain('preview_molecule')
  expect(CONNECTOR_CATALOG.find((entry) => entry.id === 'molecule')?.group).toBe('featured')
  expect(CONNECTOR_CATALOG.find((entry) => entry.id === 'pubmed')?.group).toBe('directory')
})

describe('PDC clinical tool host integration', () => {
  it('exposes the package tool through the host registry and generated Skill', () => {
    const descriptor = getDescriptor('pdc', 'pdc_list_clinical')!
    expect(getConnectorTools('pdc')).toContain(descriptor)
    expect(descriptor.credentialKeys).toEqual([])
    expect(() => validateToolArguments(descriptor, descriptor.exampleArgs!)).not.toThrow()
    expect(() => validateToolArguments(descriptor, {})).toThrow('invalid_arguments')
    const doc = renderSkillDoc('pdc')
    expect(doc).toContain('### pdc_list_clinical')
    expect(doc).toContain(JSON.stringify(descriptor.exampleArgs))
    expect(doc).toContain('completeness: "unknown"')
  })
})
