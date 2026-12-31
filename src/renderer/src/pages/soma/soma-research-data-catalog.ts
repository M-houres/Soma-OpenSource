export type SomaResearchDataDomainId =
  | 'literature'
  | 'clinical'
  | 'genomics'
  | 'structure'
  | 'chemistry'
  | 'imaging'
  | 'infrastructure'
  | 'custom-mcp'

type SomaResearchDataDomainCopy = {
  readonly zh: string
  readonly en: string
}

export type SomaResearchDataDomainDefinition = {
  id: SomaResearchDataDomainId
  label: SomaResearchDataDomainCopy
  description: SomaResearchDataDomainCopy
}

/**
 * Connectors and database sources share one browsing taxonomy. The catalogue keeps the
 * original records intact, but users see a single set of research domains instead of a pair of
 * disconnected tabs.
 */
export const SOMA_RESEARCH_DATA_DOMAINS: readonly SomaResearchDataDomainDefinition[] = [
  {
    id: 'literature',
    label: { zh: '文献与出版', en: 'Literature & publishing' },
    description: {
      zh: '生物医学索引、预印本、全文与文献仓储',
      en: 'Biomedical indexes, preprints, full text and literature archives'
    }
  },
  {
    id: 'clinical',
    label: { zh: '临床、人群与监管', en: 'Clinical, population & regulatory' },
    description: {
      zh: '临床试验、队列、人群调查、疾病知识与监管数据',
      en: 'Trials, cohorts, population surveys, clinical knowledge and regulatory data'
    }
  },
  {
    id: 'genomics',
    label: { zh: '基因组、组学与变异', en: 'Genomics, omics & variation' },
    description: {
      zh: '基因组注释、变异、表达、单细胞与多组学资源',
      en: 'Genome annotation, variation, expression, single-cell and multi-omic resources'
    }
  },
  {
    id: 'structure',
    label: { zh: '蛋白、结构与通路', en: 'Proteins, structures & pathways' },
    description: {
      zh: '蛋白条目、结构坐标、互作、通路与功能注释',
      en: 'Protein entries, structures, interactions, pathways and functional annotation'
    }
  },
  {
    id: 'chemistry',
    label: { zh: '药物、化学与毒理', en: 'Drugs, chemistry & toxicology' },
    description: {
      zh: '化合物、靶点、药理、不良反应与化学知识库',
      en: 'Compounds, targets, pharmacology, adverse events and chemistry knowledge bases'
    }
  },
  {
    id: 'imaging',
    label: { zh: '影像与神经', en: 'Imaging & neuroscience' },
    description: {
      zh: '医学影像、神经影像、脑图谱与影像队列',
      en: 'Medical imaging, neuroimaging, brain atlases and imaging cohorts'
    }
  },
  {
    id: 'infrastructure',
    label: { zh: '通用数据与研究基础设施', en: 'Research infrastructure' },
    description: {
      zh: '公开网页取数、研究归档、基金与通用科研资源',
      en: 'Public web retrieval, research archives, funding and general research resources'
    }
  },
  {
    id: 'custom-mcp',
    label: { zh: '自定义连接器', en: 'Custom connectors' },
    description: {
      zh: '由你添加的 MCP 服务；启停状态单独管理',
      en: 'MCP services you add; enablement is managed separately'
    }
  }
]

const CONNECTOR_DOMAIN_TO_RESEARCH_DATA_DOMAIN: Record<string, SomaResearchDataDomainId> = {
  literature: 'literature',
  clinical: 'clinical',
  genomics: 'genomics',
  omics: 'genomics',
  structure: 'structure',
  chemistry: 'chemistry',
  infrastructure: 'infrastructure',
  'custom-mcp': 'custom-mcp'
}

const DATABASE_CATEGORY_TO_RESEARCH_DATA_DOMAIN: Record<string, SomaResearchDataDomainId> = {
  'literature-repositories': 'literature',
  'clinical-population': 'clinical',
  'clinical-knowledge': 'clinical',
  'genomics-omics': 'genomics',
  'protein-structure': 'structure',
  'protein-pathway': 'structure',
  'drug-toxicology': 'chemistry',
  'chemistry-knowledge': 'chemistry',
  'imaging-neuro': 'imaging'
}

export const somaResearchDataDomainIdForConnector = (domainId: string): SomaResearchDataDomainId =>
  CONNECTOR_DOMAIN_TO_RESEARCH_DATA_DOMAIN[domainId] ?? 'infrastructure'

export const somaResearchDataDomainIdForDatabase = (categoryId: string): SomaResearchDataDomainId =>
  DATABASE_CATEGORY_TO_RESEARCH_DATA_DOMAIN[categoryId] ?? 'infrastructure'

export const presentSomaResearchDataDomain = (
  domainId: string,
  language: string
): { id: string; label: string; description: string } => {
  const domain =
    SOMA_RESEARCH_DATA_DOMAINS.find((candidate) => candidate.id === domainId) ??
    SOMA_RESEARCH_DATA_DOMAINS[SOMA_RESEARCH_DATA_DOMAINS.length - 1]
  const zh = language.toLowerCase().startsWith('zh')
  return {
    id: domain.id,
    label: zh ? domain.label.zh : domain.label.en,
    description: zh ? domain.description.zh : domain.description.en
  }
}

export const somaLanguageIsChinese = (language: string): boolean =>
  language.toLowerCase().startsWith('zh')
