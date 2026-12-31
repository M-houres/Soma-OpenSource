import { createRequire } from 'node:module'

import {
  ConnectorArgumentsError,
  createConnectorRegistry,
  type ConnectorRegistry,
  type ToolDescriptor
} from '@aipoch/connector-core'
import { publishUserFile } from '../user-file-publisher'

type ConnectorFactoryModule = Readonly<{
  createEncoriTools: (
    publish: (
      path: string,
      write: (temporary: string) => Promise<void>,
      signal?: AbortSignal
    ) => Promise<void>
  ) => ToolDescriptor[]
}>

const requireBuiltin = createRequire(import.meta.url)

// Public bio databases occasionally take tens of seconds under load. Raise both the per-request
// idle timeout and the whole-call budget for the slowest read-only connectors without weakening the
// tighter defaults used by fast APIs and custom services.
const CONNECTOR_TIMEOUT_PROFILES: Readonly<
  Record<string, Readonly<{ requestTimeoutMs: number; totalTimeoutMs: number }>>
> = {
  chembl: { requestTimeoutMs: 60_000, totalTimeoutMs: 240_000 },
  'cancer-models': { requestTimeoutMs: 60_000, totalTimeoutMs: 240_000 },
  pubmed: { requestTimeoutMs: 60_000, totalTimeoutMs: 180_000 },
  biomart: { requestTimeoutMs: 60_000, totalTimeoutMs: 180_000 },
  genes: { requestTimeoutMs: 45_000, totalTimeoutMs: 150_000 },
  literature: { requestTimeoutMs: 45_000, totalTimeoutMs: 180_000 },
  expression: { requestTimeoutMs: 60_000, totalTimeoutMs: 180_000 },
  pdc: { requestTimeoutMs: 45_000, totalTimeoutMs: 150_000 }
}

const loadTools = (moduleId: string, exportName: string): ToolDescriptor[] => {
  const connectorModule = requireBuiltin(`@aipoch/connector-builtins/${moduleId}`) as Record<
    string,
    unknown
  >
  const descriptors = connectorModule[exportName]
  if (!Array.isArray(descriptors))
    throw new Error(`Connector builtin ${moduleId} does not export ${exportName}.`)
  return (descriptors as ToolDescriptor[]).map((tool) => {
    const profile = CONNECTOR_TIMEOUT_PROFILES[tool.connector]
    if (!profile) return tool
    return {
      ...tool,
      requestTimeoutMs: tool.requestTimeoutMs ?? profile.requestTimeoutMs,
      retryTimeouts: tool.retryTimeouts ?? true,
      totalTimeoutMs: tool.totalTimeoutMs ?? profile.totalTimeoutMs
    }
  })
}

const buildBuiltinConnectorRegistry = (): ConnectorRegistry => {
  const encori = requireBuiltin('@aipoch/connector-builtins/encori') as ConnectorFactoryModule
  const moleculeTools = loadTools('molecule', 'MOLECULE_TOOLS')
  const moleculePreviewTool: ToolDescriptor = {
    id: 'preview_molecule',
    connector: 'molecule',
    credentialKeys: [],
    description:
      'Validate a 2D chemical structure and open it in the preview panel in one call. Pass a `smiles` or a `molfile`; the structure is saved as a canonical .mol artifact this turn and rendered read-only with OpenChemLib. Returns the saved artifact id. Call it during an assistant turn (the file is attached to the current turn).',
    input: moleculeTools[0]!.input,
    returns:
      '`{ "valid": bool, "artifact_id": str, "version_id": str, "version_number": int, "filename": str, "smiles": str, "formula": str, "molecular_weight": float, "heavy_atom_count": int }` on success. `artifact_id` identifies the stable Artifact lineage; `version_id` identifies the immutable saved Version. `heavy_atom_count` excludes implicit and explicit hydrogens, including hydrogen isotopes. On an unparseable structure: `{ "valid": false, "error": str }`. The saved .mol artifact opens automatically in the preview panel.',
    exampleArgs: { smiles: 'CC(=O)Oc1ccccc1C(=O)O', filename: 'aspirin' },
    run: async (): Promise<unknown> => {
      throw new Error(
        'preview_molecule is handled by the app runtime and cannot run in this context.'
      )
    }
  }
  const tools: ToolDescriptor[] = [
    ...loadTools('alliance', 'ALLIANCE_TOOLS'),
    ...loadTools('biomart', 'BIOMART_TOOLS'),
    ...loadTools('biorxiv', 'BIORXIV_TOOLS'),
    ...loadTools('cancer-models', 'CANCER_MODELS_TOOLS'),
    ...loadTools('cellosaurus', 'CELLOSAURUS_TOOLS'),
    ...loadTools('cellguide', 'CELLGUIDE_TOOLS'),
    ...loadTools('cellxgene-discover', 'CELLXGENE_DISCOVER_TOOLS'),
    ...loadTools('broad-single-cell', 'BROAD_SINGLE_CELL_TOOLS'),
    ...loadTools('chembl', 'CHEMBL_TOOLS'),
    ...loadTools('chemistry', 'CHEMISTRY_TOOLS'),
    ...loadTools('clinical-genomics', 'CLINICAL_GENOMICS_TOOLS'),
    ...loadTools('clinpgx', 'CLINPGX_TOOLS'),
    ...loadTools('clinical-trials', 'CLINICAL_TRIALS_TOOLS'),
    ...loadTools('drug-regulatory', 'DRUG_REGULATORY_TOOLS'),
    ...encori.createEncoriTools((path, write, signal) =>
      publishUserFile(path, write, { exclusive: true, signal })
    ),
    ...loadTools('expression', 'EXPRESSION_TOOLS'),
    ...loadTools('genes', 'GENES_TOOLS'),
    ...loadTools('genomes', 'GENOMES_TOOLS'),
    ...loadTools('gdc', 'GDC_TOOLS'),
    ...loadTools('pdc', 'PDC_TOOLS'),
    ...loadTools('human-genetics', 'HUMAN_GENETICS_TOOLS'),
    ...loadTools('hmmer', 'HMMER_TOOLS'),
    ...loadTools('iedb', 'IEDB_TOOLS'),
    ...loadTools('interproscan', 'INTERPROSCAN_TOOLS'),
    ...loadTools('literature', 'LITERATURE_TOOLS'),
    ...loadTools('semantic-scholar', 'SEMANTIC_SCHOLAR_TOOLS'),
    ...loadTools('monarch', 'MONARCH_TOOLS'),
    ...moleculeTools,
    moleculePreviewTool,
    ...loadTools('omics-archives', 'OMICS_ARCHIVES_TOOLS'),
    ...loadTools('pathway-commons', 'PATHWAY_COMMONS_TOOLS'),
    ...loadTools('protein-annotation', 'PROTEIN_ANNOTATION_TOOLS'),
    ...loadTools('pubmed', 'PUBMED_TOOLS'),
    ...loadTools('regulation', 'REGULATION_TOOLS'),
    ...loadTools('research-resources', 'RESEARCH_RESOURCES_TOOLS'),
    ...loadTools('research-browser', 'RESEARCH_BROWSER_TOOLS'),
    ...loadTools('rna', 'RNA_TOOLS'),
    ...loadTools('structures', 'STRUCTURES_TOOLS'),
    ...loadTools('variants', 'VARIANTS_TOOLS'),
    ...loadTools('zenodo', 'ZENODO_TOOLS'),
    ...loadTools('zinc', 'ZINC_TOOLS')
  ]
  return createConnectorRegistry(tools)
}

// Connector implementations are a large optional capability. Keep their module graph off the
// startup path and load it on the first connector operation instead.
let loadedRegistry: ConnectorRegistry | undefined
const registry = (): ConnectorRegistry => {
  loadedRegistry ??= buildBuiltinConnectorRegistry()
  return loadedRegistry
}

export { ALL_CONNECTOR_IDS } from './connector-ids'

export const builtinConnectorRegistry: ConnectorRegistry = {
  get connectorIds() {
    return registry().connectorIds
  },
  getConnectorTools: (connector) => registry().getConnectorTools(connector),
  getDescriptor: (connector, method) => registry().getDescriptor(connector, method),
  validateToolArguments(descriptor, args) {
    try {
      registry().validateToolArguments(descriptor, args)
    } catch (error) {
      if (error instanceof ConnectorArgumentsError) {
        error.message +=
          ` Correct the arguments to match the Input schema in the loaded mcp-${descriptor.connector} Skill, then retry the same method once. ` +
          'Do not retry unchanged or bypass host.mcp.'
      }
      throw error
    }
  }
}

export const { getConnectorTools, getDescriptor, validateToolArguments } = builtinConnectorRegistry
