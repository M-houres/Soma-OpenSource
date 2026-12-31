// Presentation and label helpers over the shared bundled source-to-Connector map.
import { SOMA_DATABASE_CONNECTOR_IDS } from '../../../../shared/soma-database-connector-map'

export { SOMA_DATABASE_CONNECTOR_IDS }
export const SOMA_DATABASE_CONNECTOR_LABELS: Readonly<Record<string, string>> = {
  'research-browser': '网页取数',
  iedb: 'IEDB',
  monarch: 'Monarch',
  chemistry: 'PubChem / ChEBI / BindingDB',
  literature: '文献索引',
  pubmed: 'PubMed / PMC',
  genes: '基因与蛋白注释',
  'pathway-commons': 'Pathway Commons',
  genomes: '基因组浏览器',
  variants: '变异数据库',
  'clinical-trials': 'ClinicalTrials.gov',
  'clinical-genomics': '临床基因组',
  structures: '结构数据库',
  chembl: 'ChEMBL',
  biorxiv: 'bioRxiv / medRxiv',
  'drug-regulatory': 'openFDA',
  'human-genetics': '人类遗传学',
  expression: '表达数据库',
  'protein-annotation': '蛋白注释',
  'cancer-models': 'cBioPortal',
  gdc: 'GDC',
  'omics-archives': '组学归档',
  'cellxgene-discover': 'CELLxGENE',
  cellosaurus: 'Cellosaurus',
  regulation: 'ENCODE / JASPAR',
  zenodo: 'Zenodo'
}

export const SOMA_DATABASE_CONNECTOR_LABELS_EN: Readonly<Record<string, string>> = {
  'research-browser': 'Web retrieval',
  iedb: 'IEDB',
  monarch: 'Monarch',
  chemistry: 'PubChem / ChEBI / BindingDB',
  literature: 'Literature indexes',
  pubmed: 'PubMed / PMC',
  genes: 'Gene and protein annotation',
  'pathway-commons': 'Pathway Commons',
  genomes: 'Genome browsers',
  variants: 'Variant databases',
  'clinical-trials': 'ClinicalTrials.gov',
  'clinical-genomics': 'Clinical genomics',
  structures: 'Structure databases',
  chembl: 'ChEMBL',
  biorxiv: 'bioRxiv / medRxiv',
  'drug-regulatory': 'openFDA',
  'human-genetics': 'Human genetics',
  expression: 'Expression databases',
  'protein-annotation': 'Protein annotation',
  'cancer-models': 'cBioPortal',
  gdc: 'GDC',
  'omics-archives': 'Omics archives',
  'cellxgene-discover': 'CELLxGENE',
  cellosaurus: 'Cellosaurus',
  regulation: 'ENCODE / JASPAR',
  zenodo: 'Zenodo'
}

export const somaDatabaseConnectorId = (slug: string): string | undefined =>
  SOMA_DATABASE_CONNECTOR_IDS[slug]

export const presentSomaDatabaseConnector = (
  slug: string,
  language: string
): { id: string; label: string } | undefined => {
  const id = SOMA_DATABASE_CONNECTOR_IDS[slug]
  if (!id) return undefined
  const zh = language.toLowerCase().startsWith('zh')
  const label = (zh ? SOMA_DATABASE_CONNECTOR_LABELS : SOMA_DATABASE_CONNECTOR_LABELS_EN)[id] ?? id
  return { id, label }
}
