import { execFileSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'

import { ParserEngine } from '@aipoch/connector-core'
import { redactSensitiveText } from '@aipoch/diagnostics'

import { getConnectorTools } from '../src/main/connectors/registry'

type LiveConnectorCheck = {
  connector: string
  method: string
  args: Record<string, unknown>
  validate: (value: unknown) => string
}

const asRecord = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined

const arrayAt = (value: unknown, key: string): unknown[] => {
  const array = asRecord(value)?.[key]
  return Array.isArray(array) ? array : []
}

const requireItems = (value: unknown, key: string, label: string): string => {
  const items = arrayAt(value, key)
  if (items.length === 0) throw new Error(`${label} returned no ${key}`)
  return `${label}: ${items.length} ${key}`
}

const checks: LiveConnectorCheck[] = [
  {
    connector: 'pubmed',
    method: 'search_articles',
    args: { query: 'GLP-1 receptor agonist type 2 diabetes', max_results: 2 },
    validate: (value) => {
      const pmids = arrayAt(value, 'pmids')
      if (pmids.length === 0) throw new Error('PubMed returned no PMIDs')
      return `PubMed PMIDs: ${pmids.join(', ')}`
    }
  },
  {
    connector: 'clinical-trials',
    method: 'search_trials',
    args: {
      condition: 'type 2 diabetes',
      status: ['RECRUITING'],
      page_size: 2,
      count_total: true
    },
    validate: (value) => requireItems(value, 'items', 'ClinicalTrials.gov')
  },
  {
    connector: 'biorxiv',
    method: 'get_categories',
    args: {},
    validate: (value) => requireItems(value, 'categories', 'bioRxiv')
  },
  {
    connector: 'drug-regulatory',
    method: 'get_drug_statistics',
    args: {},
    validate: (value) => {
      const total = asRecord(value)?.total_applications
      if (typeof total !== 'number' || total <= 0) throw new Error('openFDA returned no applications')
      return `openFDA applications: ${total}`
    }
  },
  {
    connector: 'genes',
    method: 'query_genes',
    args: {
      terms: ['TP53'],
      scopes: 'symbol',
      fields: 'symbol,name,entrezgene,ensembl.gene',
      species: 'human'
    },
    validate: (value) => requireItems(value, 'records', 'MyGene')
  },
  {
    connector: 'structures',
    method: 'pdb_get_structures',
    args: { pdb_ids: ['1TUP'] },
    validate: (value) => requireItems(value, 'records', 'PDB')
  },
  {
    connector: 'chembl',
    method: 'compound_search',
    args: { name: 'aspirin', limit: 2 },
    validate: (value) => requireItems(value, 'compounds', 'ChEMBL')
  },
  {
    connector: 'cancer-models',
    method: 'cbioportal_list_studies',
    args: { keyword: 'glioma' },
    validate: (value) => requireItems(value, 'studies', 'cBioPortal')
  },
  {
    connector: 'monarch',
    method: 'monarch_get_disease_phenotypes',
    args: { disease_id: 'MONDO:0007947', limit: 3 },
    validate: (value) => requireItems(value, 'associations', 'Monarch')
  },
  {
    connector: 'molecule',
    method: 'render_molecule',
    args: { smiles: 'CC(=O)Oc1ccccc1C(=O)O', filename: 'aspirin' },
    validate: (value) => {
      const record = asRecord(value)
      if (record?.valid !== true || typeof record.molfile !== 'string' || record.molfile.length === 0) {
        throw new Error('Molecule renderer returned no valid molfile')
      }
      return `Molecule molfile bytes: ${record.molfile.length}`
    }
  },
  {
    connector: 'clinical-genomics',
    method: 'civic_search_genes',
    args: { entrez_symbol: 'BRAF' },
    validate: (value) => requireItems(value, 'records', 'CIViC')
  },
  {
    connector: 'cellosaurus',
    method: 'search_cell_lines',
    args: { query: 'HeLa', limit: 2 },
    validate: (value) => requireItems(value, 'cell_lines', 'Cellosaurus')
  },
  {
    connector: 'biomart',
    method: 'get_translation',
    args: {
      mart: 'ENSEMBL_MART_ENSEMBL',
      dataset: 'hsapiens_gene_ensembl',
      from_attr: 'hgnc_symbol',
      to_attr: 'ensembl_gene_id',
      target: 'TP53'
    },
    validate: (value) => {
      if (typeof value !== 'string' || value.trim().length === 0) {
        throw new Error('Ensembl BioMart returned no gene identifier')
      }
      return `Ensembl BioMart: ${value.trim()}`
    }
  }
]

const git = (...args: string[]): string => {
  try {
    return execFileSync('git', args, { encoding: 'utf8' }).trim()
  } catch {
    return 'unknown'
  }
}

async function main(): Promise<void> {
  const outputPath = resolve(
    process.argv[2] ?? 'docs/evidence/2026-10-26/live-connectors/w5-live-connectors.json'
  )
  const engine = new ParserEngine({
    redactDiagnosticText: redactSensitiveText,
    userAgent: 'Mozilla/5.0 (compatible; Soma/1.0; +https://soma.restin.top)',
    timeoutMs: 45_000,
    totalTimeoutMs: 60_000,
    retries: 1
  })
  const startedAt = new Date().toISOString()
  const results: Record<string, unknown>[] = []

  for (const check of checks) {
    const descriptor = getConnectorTools(check.connector).find((tool) => tool.id === check.method)
    const started = Date.now()
    if (!descriptor) {
      results.push({
        connector: check.connector,
        method: check.method,
        status: 'failed',
        durationMs: 0,
        error: 'Tool descriptor is missing from the current registry.'
      })
      continue
    }
    try {
      const value = await engine.call(
        descriptor,
        check.args,
        { ncbiEmail: process.env.NCBI_EMAIL, ncbiApiKey: process.env.NCBI_API_KEY },
        AbortSignal.timeout(65_000)
      )
      const proof = check.validate(value)
      const serialized = JSON.stringify(value)
      results.push({
        connector: check.connector,
        method: check.method,
        status: 'passed',
        durationMs: Date.now() - started,
        proof,
        resultBytes: Buffer.byteLength(serialized),
        resultPreview: serialized.slice(0, 1200)
      })
    } catch (error) {
      results.push({
        connector: check.connector,
        method: check.method,
        status: 'failed',
        durationMs: Date.now() - started,
        error: error instanceof Error ? error.message : String(error)
      })
    }
  }

  const passed = results.filter((result) => result.status === 'passed').length
  const report = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    startedAt,
    head: git('rev-parse', 'HEAD'),
    branch: git('branch', '--show-current'),
    engine: 'ParserEngine',
    total: results.length,
    passed,
    failed: results.length - passed,
    results
  }

  await mkdir(dirname(outputPath), { recursive: true })
  await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8')
  console.log(`Live Connector checks: ${passed}/${results.length} passed`)
  console.log(`Evidence: ${outputPath}`)
  if (passed !== results.length) process.exitCode = 1
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
