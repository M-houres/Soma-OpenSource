import { describe, expect, it } from 'vitest'

import type { ConnectorView, SkillView } from '../../../../shared/settings'

import {
  applySomaSkillCatalogPresentation,
  buildSomaSkillCatalog,
  canonicalSomaSkillId,
  collapseSomaInstalledSkillDuplicates,
  countBrowsableOfficialSkills,
  filterSomaConnectors,
  filterSomaSkillCatalog,
  filterSomaSkills,
  groupSomaConnectors,
  hasChinesePresentation,
  matchSomaConnectors,
  matchesSomaMarketplaceSkill,
  matchSomaSkills,
  presentConnectorDescription,
  presentConnectorName,
  presentConnectorPath,
  presentConnectorSkillName,
  presentMarketplaceSkillPath,
  presentSomaInstalledSkillMetadata,
  presentSomaSkillApplicability,
  presentSomaConnectorIdName,
  presentSomaSkillCatalogDescription,
  presentSomaSkillCatalogOrigin,
  presentSomaSkillCatalogName,
  presentSomaSkillCatalogPath,
  presentSomaSkillIdName,
  presentSkillDescription,
  presentSkillName,
  presentSkillPath,
  resolveSomaSkillPackageItems,
  somaSkillCatalogIdentity,
  SOMA_BUNDLED_SKILLS,
  SOMA_INSTALLED_SKILL_METADATA,
  SOMA_INSTALLED_SKILL_METADATA_IDS
} from './resource-catalog'
import { findSomaSkillPresentationFields } from './soma-skill-presentation-fields'
import { SOMA_CLOUD_SKILLS } from './soma-cloud-skills.generated'
import { SOMA_SKILL_PACKAGE_CATALOG } from '../../../../shared/soma-skill-packages.generated'
import { SOMA_DISCOVERABLE_MARKETPLACE_SKILLS } from './soma-marketplace-catalog'
import {
  SOMA_OFFICIAL_SKILL_INTERNAL_IDS,
  SOMA_OFFICIAL_SKILL_METADATA,
  SOMA_OFFICIAL_SKILL_PRESENTATION
} from './soma-official-skills.generated'
import { SOMA_CLOUD_MARKETPLACE_SKILLS, SOMA_SKILL_GROUPS } from './soma-skill-group-catalog'

const skill = (id: string, name = id, description = ''): SkillView => ({
  id,
  name,
  displayName: name,
  description,
  source: 'featured',
  updatedAt: '2026-01-01T00:00:00.000Z',
  enabled: true
})

const connector = (id: string, displayName = id, description = ''): ConnectorView => ({
  id,
  name: id,
  displayName,
  description,
  sources: [displayName],
  requiresNcbi: false,
  enabled: true,
  autoAllow: false,
  group: 'featured'
})

const skillIds = [
  'alphafold2',
  'boltz',
  'borzoi',
  'chai1',
  'compute-env-setup',
  'customize',
  'diffdock',
  'env-management',
  'fair-esm2',
  'esmfold2',
  'evo2',
  'figure-composer',
  'figure-style',
  'indication-dossier',
  'ligandmpnn',
  'literature-review',
  'openfold3',
  'paper-narrative',
  'proteinmpnn',
  'remote-compute-ssh',
  'scgpt',
  'scvi-tools',
  'solublempnn'
]

const connectorIds = [
  'alliance',
  'biomart',
  'biorxiv',
  'cancer-models',
  'cellguide',
  'cellosaurus',
  'cellxgene-discover',
  'chembl',
  'chemistry',
  'clinical-genomics',
  'clinical-trials',
  'drug-regulatory',
  'encori',
  'expression',
  'gdc',
  'genes',
  'genomes',
  'hmmer',
  'human-genetics',
  'iedb',
  'interproscan',
  'literature',
  'molecule',
  'monarch',
  'omics-archives',
  'pathway-commons',
  'pdc',
  'protein-annotation',
  'pubmed',
  'regulation',
  'research-browser',
  'research-resources',
  'rna',
  'structures',
  'variants',
  'zenodo',
  'zinc'
]

describe('Soma resource catalog', () => {
  it('projects internal connector Skill IDs to their product names', () => {
    expect(presentConnectorSkillName('mcp-chemistry')).toBe('PubChem 化合物与反应')
    expect(presentConnectorSkillName('mcp-pubmed')).toBe('PubMed 生物医学文献')
    expect(presentConnectorSkillName('mcp-custom-lab')).toBeUndefined()
    expect(presentConnectorSkillName('文献综述')).toBeUndefined()
  })

  it('projects the complete Soma Cloud catalog into product cards', () => {
    expect(SOMA_CLOUD_MARKETPLACE_SKILLS).toHaveLength(482)
    expect(new Set(SOMA_CLOUD_MARKETPLACE_SKILLS.map((item) => item.id)).size).toBe(482)

    for (const item of SOMA_CLOUD_MARKETPLACE_SKILLS) {
      expect(item.name.trim().length).toBeGreaterThan(0)
      expect(hasChinesePresentation(item.description)).toBe(true)
      expect(hasChinesePresentation(item.subjectLabel)).toBe(true)
      expect(hasChinesePresentation(item.directionLabel)).toBe(true)
      expect(Array.isArray(item.requirements)).toBe(true)
      expect(item.groupId).toBeDefined()
    }
  })

  it('keeps installed and Marketplace-only Skills distinct in one discoverable catalog', () => {
    const installed = skillIds.map((id) => skill(id))
    const catalog = buildSomaSkillCatalog(installed)

    expect(catalog).toHaveLength(1070)
    expect(catalog.filter((item) => item.kind === 'installed')).toHaveLength(23)
    expect(catalog.filter((item) => item.kind === 'bundled')).toHaveLength(0)
    expect(catalog.filter((item) => item.kind === 'marketplace')).toHaveLength(1047)

    const firstMarketplaceSkill = SOMA_DISCOVERABLE_MARKETPLACE_SKILLS.find(
      (item) => !SOMA_OFFICIAL_SKILL_PRESENTATION[item.id]
    )!
    expect(
      buildSomaSkillCatalog(installed, { query: firstMarketplaceSkill.name }).some(
        (item) => item.kind === 'marketplace' && item.skill.id === firstMarketplaceSkill.id
      )
    ).toBe(true)
    expect(buildSomaSkillCatalog(installed, { enabledOnly: true })).toHaveLength(23)
  })

  it('excludes an enabled but runtime-unavailable Skill from enabled-only results', () => {
    const item = {
      kind: 'installed' as const,
      key: 'installed:runtime-unavailable',
      skill: { ...skill('runtime-unavailable'), available: false }
    }

    expect(filterSomaSkillCatalog([item], { enabledOnly: true })).toEqual([])
  })

  it('renders one card when a retired and a current install copy share one identity', () => {
    const renamed = SOMA_DISCOVERABLE_MARKETPLACE_SKILLS.find((item) => item.legacyId)!
    const retiredCopy = {
      ...skill(`imported-${renamed.legacyId}`, `imported-${renamed.legacyId}`),
      enabled: false
    }
    const currentCopy = skill(`imported-${renamed.id}`, `imported-${renamed.id}`)

    const items = buildSomaSkillCatalog([retiredCopy, currentCopy]).filter(
      (item) =>
        item.kind === 'installed' &&
        somaSkillCatalogIdentity(item) === canonicalSomaSkillId(renamed.id)
    )

    expect(items).toHaveLength(1)
    expect(items[0]?.kind === 'installed' && items[0].skill.enabled).toBe(true)
  })

  it('marks an on-demand Skill unavailable when a settled catalog does not publish it', () => {
    const settled = [{ ...SOMA_CLOUD_MARKETPLACE_SKILLS[0]!, available: true }]
    const local = SOMA_BUNDLED_SKILLS[0]!
    const item = buildSomaSkillCatalog([], { marketplaceSkills: settled }).find(
      (candidate) => somaSkillCatalogIdentity(candidate) === local.id
    )

    expect(item?.kind).toBe('marketplace')
    expect(item?.skill).toMatchObject({ available: false })
  })

  it('exposes the full cloud catalog as marketplace entries before the live index arrives', () => {
    const catalog = buildSomaSkillCatalog([])

    expect(catalog).toHaveLength(1047)
    expect(catalog.every((item) => item.kind === 'marketplace')).toBe(true)
    expect(catalog.filter((item) => item.kind === 'bundled')).toHaveLength(0)
  })

  it('merges a Marketplace Skill into its installed card after import', () => {
    const firstMarketplaceSkill = SOMA_CLOUD_MARKETPLACE_SKILLS.find(
      (item) => !SOMA_OFFICIAL_SKILL_PRESENTATION[item.id]
    )!
    const installed = [
      {
        ...skill(`imported-${firstMarketplaceSkill.id}`, firstMarketplaceSkill.id),
        source: 'imported' as const
      }
    ]

    const catalog = buildSomaSkillCatalog(installed)
    expect(catalog.filter((item) => item.kind === 'installed')).toHaveLength(1)
    expect(
      catalog.some(
        (item) => item.kind === 'marketplace' && item.skill.id === firstMarketplaceSkill.id
      )
    ).toBe(false)
    expect(presentSkillName(installed[0])).toBe(firstMarketplaceSkill.name)
    expect(presentSkillPath(installed[0])).toEqual(
      presentMarketplaceSkillPath(firstMarketplaceSkill)
    )
    expect(presentSkillPath(installed[0]).domainId).toBe(
      presentMarketplaceSkillPath(firstMarketplaceSkill).domainId
    )
    expect(hasChinesePresentation(presentSkillPath(installed[0]).domainLabel)).toBe(true)
  })

  it('keeps an installed cloud Skill labelled as cloud, not included with Soma', () => {
    const cloudSkill = SOMA_CLOUD_MARKETPLACE_SKILLS[0]!
    const installed: SkillView = {
      ...skill(`imported-${cloudSkill.id}`, cloudSkill.id),
      source: 'imported',
      displayName: cloudSkill.name
    }
    const item = buildSomaSkillCatalog([installed])[0]!
    expect(item.kind).toBe('installed')
    if (item.kind !== 'installed') throw new Error('expected an installed Skill')
    expect(item.marketplaceSkill?.id).toBe(cloudSkill.id)
    expect(presentSomaSkillCatalogOrigin(item)).toBe('cloud')
  })

  it('keeps the signed runtime presentation when an installed Skill is not in the desktop catalog', () => {
    const runtimeSkill = {
      ...SOMA_CLOUD_MARKETPLACE_SKILLS[0],
      name: '运行时中文技能',
      description: '这张卡片来自当前已验签的远程目录。'
    }
    const installed = [
      {
        ...skill(`imported-${runtimeSkill.id}`, runtimeSkill.id),
        source: 'imported' as const
      }
    ]

    const catalog = buildSomaSkillCatalog(installed, {
      query: '运行时中文',
      marketplaceSkills: [runtimeSkill]
    })
    expect(catalog).toHaveLength(1)
    const item = catalog[0]!
    expect(item.kind).toBe('installed')
    expect(presentSomaSkillCatalogName(item)).toBe(runtimeSkill.name)
    expect(presentSomaSkillCatalogDescription(item)).toBe(runtimeSkill.description)
    expect(presentSomaSkillCatalogPath(item)).toEqual(presentMarketplaceSkillPath(runtimeSkill))
  })

  it('covers the complete installed M2 inventory', () => {
    expect(skillIds).toHaveLength(23)
    expect(connectorIds).toHaveLength(37)
  })

  it('presents discipline, subject and direction for installed Skills', () => {
    expect(presentSkillPath(skill('scvi-tools'))).toMatchObject({
      domainLabel: '测序与组学',
      subjectLabel: '单细胞与虚拟细胞',
      directionLabel: '测序与组学'
    })
    expect(presentSkillPath(skill('alphafold2'))).toMatchObject({
      domainLabel: '结构、药物与设计',
      subjectLabel: '结构生物学',
      directionLabel: '结构、药物与设计'
    })
  })

  it('provides complete Chinese presentation for every installed Skill', () => {
    const skills = skillIds.map((id) => skill(id))

    for (const item of skills) {
      expect(hasChinesePresentation(presentSkillName(item))).toBe(true)
      expect(hasChinesePresentation(presentSkillDescription(item))).toBe(true)
      expect(presentSkillPath(item).subjectLabel).not.toBe('其他生命科学方向')
      expect(presentSkillPath(item).subjectLabel).not.toBe('其他临床研究方向')
      expect(presentSkillPath(item).subjectLabel).not.toBe('其他药物与结构方向')
      expect(presentSkillPath(item).subjectLabel).not.toBe('其他通用科研方向')
    }
  })

  it('localizes Specialist capability references without leaking internal ids', () => {
    expect(presentSomaSkillIdName('literature-review')).toBe('文献综述')
    expect(presentSomaSkillIdName('clinical-data-cleaner')).toBe('临床数据清洗')
    expect(presentSomaConnectorIdName('pubmed')).toBe('PubMed 生物医学文献')
    expect(presentSomaConnectorIdName('human-genetics')).toBe('GWAS / eQTL 人类遗传学')
  })

  it('gives the two host support Skills complete Chinese presentation', () => {
    for (const id of ['self-awareness', 'skill-creator']) {
      const item = skill(id)
      expect(hasChinesePresentation(presentSkillName(item))).toBe(true)
      expect(hasChinesePresentation(presentSkillDescription(item))).toBe(true)
      expect(presentSkillPath(item)).toMatchObject({
        domainLabel: '通用科研数据与计算',
        subjectLabel: '工作区与能力配置',
        directionLabel: '研究引导'
      })
    }
  })

  it('maps every discoverable official and remote Skill into a known research domain', () => {
    const internal = new Set<string>(SOMA_OFFICIAL_SKILL_INTERNAL_IDS)
    const officialSkills = Object.entries(SOMA_OFFICIAL_SKILL_PRESENTATION)
      .filter(([id]) => !internal.has(id))
      .map(([id, presentation]) => skill(id, presentation.name, presentation.description))
    const remoteSkills = SOMA_CLOUD_MARKETPLACE_SKILLS.map((item) =>
      skill(`imported-${item.id}`, item.name, item.description)
    )
    const paths = [...officialSkills, ...remoteSkills].map(presentSkillPath)

    expect(officialSkills).toHaveLength(586)
    expect(remoteSkills).toHaveLength(482)
    // The Cloud research groups collapse into five product domains; the removed local
    // marketplace snapshot used to add display-only domains for Skills that were never shipped.
    expect(new Set(paths.map((path) => path.domainId)).size).toBe(5)
    expect(paths.filter((path) => path.subjectLabel.startsWith('其他'))).toEqual([])
    expect(paths.filter((path) => !hasChinesePresentation(path.domainLabel))).toEqual([])
    expect(paths.filter((path) => !hasChinesePresentation(path.directionLabel))).toEqual([])
  })

  it('publishes input, output and prerequisites without internal Windows verification language', () => {
    expect(SOMA_INSTALLED_SKILL_METADATA_IDS).toHaveLength(25)
    expect(new Set(SOMA_INSTALLED_SKILL_METADATA_IDS).size).toBe(25)

    const internal = new Set<string>(SOMA_OFFICIAL_SKILL_INTERNAL_IDS)
    const officialIds = Object.keys(SOMA_OFFICIAL_SKILL_PRESENTATION).filter(
      (id) => !internal.has(id)
    )
    expect(officialIds).toHaveLength(586)

    for (const id of [...skillIds, ...officialIds]) {
      const metadata = presentSomaInstalledSkillMetadata(skill(id))
      expect(metadata, `missing metadata for ${id}`).toBeDefined()
      expect(hasChinesePresentation(metadata!.input)).toBe(true)
      expect(hasChinesePresentation(metadata!.output)).toBe(true)
      expect(hasChinesePresentation(metadata!.riskNote)).toBe(true)
      expect(metadata!.requirements.length).toBeGreaterThan(0)
      expect(metadata!.riskNote).not.toMatch(
        /尚未在 Windows|未经 Windows|Windows 运行边界|Windows 实机|运行环境待核验/u
      )
    }

    expect(presentSomaInstalledSkillMetadata(skill('alphafold2'))).toMatchObject({
      output: expect.stringContaining('PDB/mmCIF'),
      riskLevel: 'medium'
    })
    const generatedOnlyId = officialIds.find((id) => !(id in SOMA_INSTALLED_SKILL_METADATA))!
    expect(presentSomaInstalledSkillMetadata(skill(`imported-${generatedOnlyId}`))).toEqual(
      SOMA_OFFICIAL_SKILL_METADATA[generatedOnlyId]
    )
    expect(presentSomaInstalledSkillMetadata(skill('not-in-catalog'))).toBeUndefined()
    expect(SOMA_INSTALLED_SKILL_METADATA['remote-compute-ssh']?.riskLevel).toBe('high')
  })

  it('provides complete Chinese presentation for every installed Connector', () => {
    const connectors = connectorIds.map((id) => connector(id))

    for (const item of connectors) {
      expect(hasChinesePresentation(presentConnectorName(item))).toBe(true)
      expect(hasChinesePresentation(presentConnectorDescription(item))).toBe(true)
      expect(presentConnectorPath(item).subjectLabel).not.toBe('其他数据来源')
    }
  })

  it('keeps an unknown resource discoverable without exposing audit placeholders', () => {
    const path = presentSkillPath(
      skill('custom-paper-tool', 'Paper helper', 'Search literature and citation records')
    )
    expect(path.domainId).toBe('academic')
    expect(path.subjectLabel).not.toMatch(/其他|待复核/iu)
    expect(hasChinesePresentation(path.subjectLabel)).toBe(true)

    const connectorPath = presentConnectorPath(
      connector('custom-unknown-connector', 'Custom connector', 'Private laboratory endpoint')
    )
    expect(connectorPath.subjectLabel).not.toMatch(/其他|待复核/iu)
  })

  it('applies published Skill presentation text, grouping and search without changing identity', () => {
    const base = buildSomaSkillCatalog(
      [skill('custom-paper-tool', 'Paper helper', 'Search literature and citation records')],
      { includeBundled: false }
    )
    const group = SOMA_SKILL_GROUPS[0]!
    const [presented] = applySomaSkillCatalogPresentation(
      base,
      new Map([
        [
          'custom-paper-tool',
          {
            name: '公开技能名称',
            description: '由签名资源目录发布的技能描述。',
            groupId: group.id
          }
        ]
      ]),
      new Map(SOMA_SKILL_GROUPS.map((candidate) => [candidate.id, candidate] as const))
    )

    expect(presented).toBeDefined()
    expect(somaSkillCatalogIdentity(presented!)).toBe('custom-paper-tool')
    expect(presentSomaSkillCatalogName(presented!)).toBe('公开技能名称')
    expect(presentSomaSkillCatalogDescription(presented!)).toBe('由签名资源目录发布的技能描述。')
    expect(presentSomaSkillCatalogPath(presented!).subjectLabel).toBe(group.name)
    expect(filterSomaSkillCatalog([presented!], { query: '公开技能名称' })).toHaveLength(1)
  })

  it('uses the English Skill description only for an English UI', () => {
    const [installed] = buildSomaSkillCatalog([skill('literature-review')], {
      includeBundled: false
    })

    expect(presentSomaSkillCatalogDescription(installed!)).toContain('文献')
    const englishDescription = findSomaSkillPresentationFields(
      somaSkillCatalogIdentity(installed!)
    )?.englishDescription
    const english = presentSomaSkillCatalogDescription(installed!, englishDescription)
    expect(english).toContain('Find, verify, and synthesize scientific literature')
    expect(english).not.toMatch(/[\u4e00-\u9fff]/u)
  })

  it('falls back to the existing description when English copy is absent', () => {
    const marketplaceSkill = SOMA_DISCOVERABLE_MARKETPLACE_SKILLS.find(
      (candidate) => candidate.id === 'public-omics-study-design-report'
    )!
    const [item] = buildSomaSkillCatalog([], {
      includeBundled: false,
      marketplaceSkills: [marketplaceSkill]
    })

    expect(item?.kind).toBe('marketplace')
    expect(presentSomaSkillCatalogDescription(item!, undefined)).toBe(
      presentSomaSkillCatalogDescription(item!)
    )
    expect(presentSomaSkillCatalogDescription(item!)).toMatch(/[\u4e00-\u9fff]/u)
  })

  it('reads Skill examples and allowed tools from the canonical catalog fields', () => {
    const [installed] = buildSomaSkillCatalog([skill('literature-review')], {
      includeBundled: false
    })
    const installedFields = findSomaSkillPresentationFields(somaSkillCatalogIdentity(installed!))
    expect(installedFields?.examples).toEqual([
      '想系统检索 PubMed 并写一篇证据可追溯的综述',
      '想做文献筛选、去重和证据表'
    ])
    expect(installedFields?.allowedTools).toBeUndefined()

    const [biopython] = buildSomaSkillCatalog([skill('biopython')], {
      includeBundled: false
    })
    const biopythonFields = findSomaSkillPresentationFields(somaSkillCatalogIdentity(biopython!))
    expect(biopythonFields?.allowedTools).toEqual(['Read', 'Write', 'Edit', 'Bash'])
    expect(biopythonFields?.examples).toBeUndefined()
  })

  it('searches names, English names, aliases and path labels', () => {
    const skills = [skill('alphafold2'), skill('scvi-tools'), skill('literature-review')]

    expect(filterSomaSkills(skills, { query: 'AF2' }).map(({ id }) => id)).toEqual(['alphafold2'])
    expect(filterSomaSkills(skills, { query: '结构预测' }).map(({ id }) => id)).toEqual([
      'alphafold2'
    ])
    expect(filterSomaSkills(skills, { query: 'scvi-tools' }).map(({ id }) => id)).toEqual([
      'scvi-tools'
    ])
    expect(filterSomaSkills(skills, { query: '单细胞 批次' }).map(({ id }) => id)).toEqual([
      'scvi-tools'
    ])
    expect(filterSomaSkills(skills, { query: 'Literature review' }).map(({ id }) => id)).toEqual([
      'literature-review'
    ])
    expect(filterSomaSkills(skills, { query: '文献综述' }).map(({ id }) => id)).toEqual([
      'literature-review'
    ])
  })

  it('searches Chinese titles and catalogue numbers without exposing legacy ids', () => {
    const legacy = skill(
      'codar-genomics-skill-051d110c21d5',
      'Nanopore 碱基识别',
      '从 Nanopore 原始信号或 fast5 数据识别碱基并评估质量。'
    )

    expect(filterSomaSkills([legacy], { query: 'codar' })).toHaveLength(0)
    expect(filterSomaSkills([legacy], { query: 'Nanopore' }).map(({ id }) => id)).toEqual([
      'codar-genomics-skill-051d110c21d5'
    ])

    const pptReader = SOMA_DISCOVERABLE_MARKETPLACE_SKILLS.find(
      (skill) => skill.id === 'ppt-reader'
    )!
    expect(matchesSomaMarketplaceSkill('SOMA-SK-1051', pptReader)).toBe(true)
    expect(matchesSomaMarketplaceSkill('ppt-reader', pptReader)).toBe(false)
  })

  it('matches concrete methods to a research question without inventing resources', () => {
    const skills = [
      skill('scgpt'),
      skill('scvi-tools'),
      skill('alphafold2'),
      skill('literature-review')
    ]

    expect(
      matchSomaSkills('请分析这批单细胞数据的批次效应并做降维', skills).map(({ id }) => id)
    ).toEqual(['scvi-tools', 'scgpt'])
    expect(matchSomaSkills('', skills)).toEqual([])
  })

  it('matches concrete data sources to a research question without inventing connectivity', () => {
    const connectors = [connector('pubmed'), connector('clinical-trials'), connector('gdc')]

    expect(
      matchSomaConnectors('请检索 PubMed 上关于肥胖与糖尿病风险的文献', connectors).map(
        ({ id }) => id
      )
    ).toEqual(['pubmed'])
    expect(matchSomaConnectors('', connectors)).toEqual([])
  })

  it('groups all Connectors by data domain and localizes status-safe names', () => {
    const sections = groupSomaConnectors(connectorIds.map((id) => connector(id)))

    expect(sections.map((section) => section.label)).toEqual([
      '文献与出版',
      '临床试验与监管',
      '基因组与变异',
      '组学与表达',
      '结构与分子',
      '化学与化合物',
      '通用数据与研究基础设施'
    ])
    expect(presentConnectorName(connector('pubmed'))).toBe('PubMed 生物医学文献')
    expect(presentConnectorName(connector('clinical-trials'))).toBe('ClinicalTrials.gov 临床试验')
    expect(presentConnectorPath(connector('research-browser'))).toMatchObject({
      domainLabel: '通用数据与研究基础设施',
      subjectLabel: '公开网页取数',
      directionLabel: '公开科研网站'
    })
  })

  it('searches Connector sources by Chinese and upstream names', () => {
    const connectors = [
      connector('pubmed', 'PubMed', 'Biomedical literature'),
      connector('clinical-trials', 'Clinical Trials', 'Registry')
    ]

    expect(filterSomaConnectors(connectors, { query: 'Europe PMC' }).map(({ id }) => id)).toEqual([
      'pubmed'
    ])
    expect(filterSomaConnectors(connectors, { query: '临床试验' }).map(({ id }) => id)).toEqual([
      'clinical-trials'
    ])
  })

  it('searches the integrated literature and single-cell upstream sources', () => {
    const connectors = [
      {
        ...connector('literature', 'Literature Graph', 'Scholarly literature'),
        sources: ['OpenAlex', 'arXiv', 'Crossref', 'DataCite', 'Semantic Scholar']
      },
      {
        ...connector('cellxgene-discover', 'CELLxGENE Discover', 'Public single-cell studies'),
        sources: ['CELLxGENE Discover', 'Broad Single Cell Portal']
      }
    ]

    expect(
      filterSomaConnectors(connectors, { query: 'Semantic Scholar' }).map(({ id }) => id)
    ).toEqual(['literature'])
    expect(filterSomaConnectors(connectors, { query: 'Broad' }).map(({ id }) => id)).toEqual([
      'cellxgene-discover'
    ])
    expect(filterSomaConnectors(connectors, { query: 'SCP' }).map(({ id }) => id)).toEqual([
      'cellxgene-discover'
    ])
  })

  it('resolves every declared package Skill or reports the missing ids instead of a partial set', () => {
    const catalog = buildSomaSkillCatalog([])
    const first = SOMA_BUNDLED_SKILLS[0]!
    const second = SOMA_BUNDLED_SKILLS[1]!

    const resolved = resolveSomaSkillPackageItems(catalog, [
      first.id.toUpperCase(),
      second.id,
      'not-a-real-skill'
    ])

    expect(resolved.items.map((item) => item.skill.id)).toEqual([first.id, second.id])
    expect(resolved.missingSkillIds).toEqual(['not-a-real-skill'])
  })

  it('keeps a package Skill addressable after install renames it to its bundle folder id', () => {
    const installed = skill(
      'imported-bio-genome-annotation-functional-annotation',
      'bio-genome-annotation-functional-annotation'
    )
    const catalog = buildSomaSkillCatalog([installed])
    const entries = catalog.filter(
      (item) => somaSkillCatalogIdentity(item) === 'bio-annotation-functional'
    )

    expect(canonicalSomaSkillId(installed.id)).toBe('bio-annotation-functional')
    expect(entries).toHaveLength(1)
    expect(entries[0]?.kind).toBe('installed')
    expect(presentSomaSkillCatalogName(entries[0]!)).toBe('基因组功能注释')
    expect(
      resolveSomaSkillPackageItems(catalog, ['bio-annotation-functional', 'not-a-real-skill'])
    ).toEqual({
      items: [entries[0]],
      missingSkillIds: ['not-a-real-skill']
    })
  })

  it('treats a retired cloud Skill ID as the canonical renamed Skill', () => {
    const renamed = SOMA_CLOUD_SKILLS.find((skill) => 'legacyId' in skill && skill.legacyId)!
    const legacyId = (renamed as { legacyId: string }).legacyId

    expect(canonicalSomaSkillId(legacyId)).toBe(renamed.id)
    expect(canonicalSomaSkillId(`imported-${legacyId}`)).toBe(renamed.id)
    expect(canonicalSomaSkillId(`Imported-${legacyId}`.toUpperCase())).toBe(renamed.id)
  })

  it('collapses retired and current installed copies into the most usable card', () => {
    const renamed = SOMA_CLOUD_SKILLS.find((skill) => 'legacyId' in skill && skill.legacyId)!
    const legacyId = (renamed as { legacyId: string }).legacyId
    const retired = { ...skill(`imported-${legacyId}`), enabled: false }
    const current = skill(renamed.id)

    expect(collapseSomaInstalledSkillDuplicates([retired, current])).toEqual([current])
    expect(
      collapseSomaInstalledSkillDuplicates([
        { ...retired, enabled: true },
        { ...current, enabled: false }
      ])
    ).toEqual([{ ...retired, enabled: true }])
  })

  it('resolves a package member published under a retired cloud Skill ID', () => {
    const renamed = SOMA_CLOUD_SKILLS.find((skill) => 'legacyId' in skill && skill.legacyId)!
    const legacyId = (renamed as { legacyId: string }).legacyId
    const resolved = resolveSomaSkillPackageItems(buildSomaSkillCatalog([]), [legacyId])

    expect(resolved.missingSkillIds).toEqual([])
    expect(resolved.items.map(somaSkillCatalogIdentity)).toEqual([renamed.id])
  })

  it('does not duplicate an installed Skill whose marketplace snapshot still uses the retired ID', () => {
    const renamed = SOMA_CLOUD_SKILLS.find((skill) => 'legacyId' in skill && skill.legacyId)!
    const legacyId = (renamed as { legacyId: string }).legacyId
    const marketplaceSkill = SOMA_CLOUD_MARKETPLACE_SKILLS.find((skill) => skill.id === renamed.id)!
    const catalog = buildSomaSkillCatalog([skill(renamed.id)], {
      marketplaceSkills: [
        { ...marketplaceSkill, id: legacyId, legacyId: undefined, marketplaceId: undefined }
      ]
    })
    const matches = catalog.filter((item) => somaSkillCatalogIdentity(item) === renamed.id)

    expect(matches).toHaveLength(1)
    expect(matches[0]?.kind).toBe('installed')
  })

  it('resolves all 565 on-demand Skills across the package catalog', () => {
    expect(SOMA_SKILL_PACKAGE_CATALOG.totals).toMatchObject({
      skills: 590,
      core: 25,
      packages: 20,
      onDemandSkills: 565
    })

    const catalog = buildSomaSkillCatalog([])
    expect(catalog).toHaveLength(1047)

    for (const skillPackage of SOMA_SKILL_PACKAGE_CATALOG.packages) {
      const resolved = resolveSomaSkillPackageItems(catalog, skillPackage.skillIds)
      expect(resolved.missingSkillIds, skillPackage.id).toEqual([])
      expect(resolved.items, skillPackage.id).toHaveLength(skillPackage.count)
    }
  })

  it('counts one browsable official total and excludes runtime-only or personal Skills', () => {
    const internalId = SOMA_OFFICIAL_SKILL_INTERNAL_IDS[0]!

    expect(countBrowsableOfficialSkills([])).toBe(1068)
    expect(
      countBrowsableOfficialSkills([
        skill(internalId, 'runtime-only'),
        skill('personal-import', 'personal')
      ])
    ).toBe(1068)
  })

  it('searches the full marketplace overview and scope text', () => {
    const cellTypistSkill = SOMA_CLOUD_MARKETPLACE_SKILLS.find(
      (candidate) => candidate.id === '05-single-cell-virtual-cell-b04-t04'
    )

    expect(cellTypistSkill).toBeDefined()
    expect(matchesSomaMarketplaceSkill('CellTypist', cellTypistSkill!)).toBe(true)
  })

  it('presents stored applicability notes as clean user-facing sentences', () => {
    expect(presentSomaSkillApplicability('依赖外部来源；不得把未检索到的文献当作证据')).toBe(
      '需要可访问的文献或数据来源；未检索到的文献不应作为证据。'
    )
    expect(presentSomaSkillApplicability('部分能力需要额外运行依赖；')).toBe(
      '部分能力需要额外运行依赖。'
    )
  })
})
