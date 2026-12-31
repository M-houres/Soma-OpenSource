import type { SomaDatabaseSource } from './soma-database-sources.generated'
import type { ResearchSourceReference } from '../../../../shared/session-message-contract'
import {
  presentDatabaseSourceAccessHint,
  presentDatabaseSourceAccessLabel
} from './soma-database-source-catalog'

const chinese = (language: string): boolean => language.toLowerCase().startsWith('zh')

export const buildSomaConnectorResearchContext = (input: {
  name: string
  sources?: readonly string[]
  language: string
}): string => {
  const sources = input.sources?.filter(Boolean).join('、') ?? ''
  if (chinese(input.language)) {
    return `在本次研究中使用「${input.name}」连接器${sources ? `。数据来源：${sources}` : ''}。请先确认连接器状态、数据访问权限与凭证要求，再声明取数结果；不要把启用状态当作已验证连接。`
  }
  return `Use the ${input.name} Connector in this research${sources ? `. Sources: ${sources}` : ''}. Confirm its status, access permissions, and credential requirements before reporting retrieval; do not treat enabled status as a verified connection.`
}

export const buildSomaConnectorResearchSource = (input: {
  id: string
  name: string
  sources?: readonly string[]
  language: string
  skillId?: string
}): ResearchSourceReference => ({
  type: 'source',
  sourceKind: 'connector',
  sourceId: input.id,
  name: input.name,
  context: buildSomaConnectorResearchContext(input),
  ...(input.skillId ? { skillId: input.skillId } : {})
})

export const buildSomaDatabaseSourceResearchContext = (
  source: SomaDatabaseSource,
  language: string
): string => {
  const accessLabel = presentDatabaseSourceAccessLabel(source, language)
  const accessHint = presentDatabaseSourceAccessHint(source, language)
  if (chinese(language)) {
    return `在本次研究中考虑使用「${source.name}」（${source.id}，${source.officialHome}）。访问方式：${accessLabel}。${accessHint} 在真正取得数据前，不要声称已完成取数，也不要把目录入口当作数据结果。`
  }
  return `Consider ${source.name} (${source.id}, ${source.officialHome}) for this research. Access route: ${accessLabel}. ${accessHint} Do not claim retrieval or treat the directory entry as data before the source is actually accessed.`
}

export const buildSomaDatabaseSourceResearchSource = (
  source: SomaDatabaseSource,
  language: string,
  options?: { skillId?: string }
): ResearchSourceReference => ({
  type: 'source',
  sourceKind: 'database',
  sourceId: source.id,
  name: source.name,
  context: buildSomaDatabaseSourceResearchContext(source, language),
  ...(options?.skillId ? { skillId: options.skillId } : {})
})
