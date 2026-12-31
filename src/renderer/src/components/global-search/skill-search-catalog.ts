import {
  SOMA_CLOUD_MARKETPLACE_SKILLS,
  SOMA_PREINSTALLED_SKILL_ID_SET
} from '@/pages/soma/soma-skill-group-catalog'
import {
  SOMA_OFFICIAL_SKILL_TAXONOMY,
  SOMA_OFFICIAL_SKILL_METADATA,
  SOMA_OFFICIAL_SKILL_INTERNAL_IDS,
  SOMA_OFFICIAL_SKILL_PRESENTATION
} from '@/pages/soma/soma-official-skills.generated'
import {
  findSearchMatches,
  normalizeSearchText,
  searchTitleRank
} from '../../../../shared/search-text'

export type SkillSearchItem = {
  id: string
  name: string
  englishName: string
  description: string
  domainLabel: string
  subjectLabel: string
  directionLabel: string
  input: string
  output: string
  requirements: readonly string[]
  riskNote: string
  origin: 'bundled' | 'marketplace'
  detailKey: string
  keywords: readonly string[]
}

const DOMAIN_LABELS: Readonly<Record<string, string>> = {
  clinical: '临床与循证',
  'life-sciences': '基因组与遗传',
  'drug-structure': '蛋白、结构与分子互作',
  methods: '统计、因果与研究设计',
  academic: '文献、证据、写作与可视化',
  'data-tools': '通用科研数据与计算'
}

const subjectLabels = new Map<string, string>()
const directionLabels = new Map<string, string>()
for (const domain of SOMA_OFFICIAL_SKILL_TAXONOMY) {
  for (const subject of domain.subjects) {
    subjectLabels.set(`${domain.id}/${subject.id}`, subject.label)
    for (const direction of subject.directions)
      directionLabels.set(`${domain.id}/${subject.id}/${direction.id}`, direction.label)
  }
}

const internalSkillIds = new Set(SOMA_OFFICIAL_SKILL_INTERNAL_IDS.map((id) => id.toLowerCase()))
const bundledSkills: SkillSearchItem[] = Object.entries(SOMA_OFFICIAL_SKILL_PRESENTATION)
  .filter(([id]) => !internalSkillIds.has(id.toLowerCase()))
  .map(([id, presentation]) => {
    const metadata = SOMA_OFFICIAL_SKILL_METADATA[id]
    // Only the preinstalled Skills ship with the app. The other library Skills are published to
    // Soma Cloud and need an install, so the result row and its deep link must use that catalog.
    const preinstalled = SOMA_PREINSTALLED_SKILL_ID_SET.has(id.toLowerCase())
    return {
      id,
      name: presentation.name,
      englishName: id,
      description: presentation.description,
      domainLabel: DOMAIN_LABELS[presentation.domainId] ?? presentation.domainId,
      subjectLabel:
        subjectLabels.get(`${presentation.domainId}/${presentation.subjectId}`) ??
        presentation.subjectId,
      directionLabel:
        directionLabels.get(
          `${presentation.domainId}/${presentation.subjectId}/${presentation.directionId}`
        ) ?? presentation.directionId,
      input: metadata?.input ?? '',
      output: metadata?.output ?? '',
      requirements: metadata?.requirements ?? [],
      riskNote: metadata?.riskNote ?? '',
      origin: preinstalled ? ('bundled' as const) : ('marketplace' as const),
      detailKey: preinstalled ? `bundled:${id}` : `marketplace:${id}`,
      keywords: [...presentation.aliases, id]
    }
  })

const bundledIds = new Set(bundledSkills.map((skill) => skill.id.toLowerCase()))
// Global search and the Skills library expose the same Soma Cloud catalog.
const marketplaceCatalogSkills = [...SOMA_CLOUD_MARKETPLACE_SKILLS]
  .filter((skill, index, skills) => {
    const id = skill.id.toLowerCase()
    return skills.findIndex((candidate) => candidate.id.toLowerCase() === id) === index
  })
  .filter((skill) => !bundledIds.has(skill.id.toLowerCase()))
const marketplaceSkills: SkillSearchItem[] = marketplaceCatalogSkills
  .filter((skill) => !bundledIds.has(skill.id.toLowerCase()))
  .map((skill) => ({
    id: skill.id,
    name: skill.name,
    englishName: skill.englishName,
    description: skill.description,
    domainLabel:
      'groupId' in skill && skill.groupId
        ? skill.directionLabel
        : (DOMAIN_LABELS[skill.domainId] ?? skill.domainId),
    subjectLabel: skill.subjectLabel,
    directionLabel: skill.directionLabel,
    input: '',
    output: skill.output,
    requirements: skill.requirements,
    riskNote: '',
    origin: 'marketplace' as const,
    detailKey: `marketplace:${skill.id}`,
    keywords: [skill.englishName, skill.id, ...skill.tags, skill.subjectLabel, skill.directionLabel]
  }))

const SKILLS = [...bundledSkills, ...marketplaceSkills]
type RankedSkill = { skill: SkillSearchItem; score: number }

const skillScore = (skill: SkillSearchItem, query: string): number => {
  const needle = normalizeSearchText(query.trim())
  if (!needle) return 0
  const titleRank = Math.max(
    searchTitleRank(skill.name, query),
    searchTitleRank(skill.englishName, query)
  )
  const aliasMatch = skill.keywords.some((keyword) => normalizeSearchText(keyword).includes(needle))
  const descriptionMatch = findSearchMatches(skill.description, query, 1).length > 0
  const taxonomyMatch =
    findSearchMatches(
      `${skill.subjectLabel} ${skill.directionLabel} ${skill.domainLabel}`,
      query,
      1
    ).length > 0
  if (!titleRank && !aliasMatch && !descriptionMatch && !taxonomyMatch) return 0
  return (
    titleRank * 12 + (aliasMatch ? 6 : 0) + (taxonomyMatch ? 3 : 0) + (descriptionMatch ? 2 : 0)
  )
}

export const searchSomaSkills = (query: string): SkillSearchItem[] => {
  if (!query.trim()) return []
  return SKILLS.map((skill): RankedSkill => ({ skill, score: skillScore(skill, query) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.skill.name.localeCompare(b.skill.name, 'zh-Hans-CN'))
    .map((entry) => entry.skill)
}

export const SOMA_SKILL_SEARCH_COUNT = SKILLS.length
