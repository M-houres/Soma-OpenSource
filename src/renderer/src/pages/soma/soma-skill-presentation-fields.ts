import allSkillsDocument from '../../../../../resources/cloud-skills/all-skills.json'

// The generated Skill catalogs intentionally carry only display identity. The optional
// presentation fields ship with the canonical resource catalog, so read them here instead of
// duplicating 500+ English descriptions into another generated module.
export type SomaSkillPresentationFields = Readonly<{
  englishDescription?: string
  examples?: readonly string[]
  allowedTools?: readonly string[]
}>

type RawCatalogSkill = Readonly<{
  id?: unknown
  englishDescription?: unknown
  examples?: unknown
  allowedTools?: unknown
}>

const catalogDocument = allSkillsDocument as unknown as Readonly<{
  skills?: readonly RawCatalogSkill[]
}>

const presentationText = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined
  const text = value.trim()
  return text || undefined
}

const presentationList = (value: unknown): readonly string[] | undefined => {
  if (!Array.isArray(value)) return undefined
  const entries: string[] = []
  for (const entry of value) {
    const text = presentationText(entry)
    if (text && !entries.includes(text)) entries.push(text)
  }
  return entries.length > 0 ? entries : undefined
}

const buildPresentationFields = (): ReadonlyMap<string, SomaSkillPresentationFields> => {
  const byId = new Map<string, SomaSkillPresentationFields>()
  for (const skill of catalogDocument.skills ?? []) {
    const id = presentationText(skill.id)
    if (!id) continue
    const englishDescription = presentationText(skill.englishDescription)
    const examples = presentationList(skill.examples)
    const allowedTools = presentationList(skill.allowedTools)
    if (!englishDescription && !examples && !allowedTools) continue
    byId.set(id.toLocaleLowerCase(), {
      ...(englishDescription ? { englishDescription } : {}),
      ...(examples ? { examples } : {}),
      ...(allowedTools ? { allowedTools } : {})
    })
  }
  return byId
}

const PRESENTATION_FIELDS_BY_SKILL_ID = buildPresentationFields()

export const findSomaSkillPresentationFields = (
  skillId: string
): SomaSkillPresentationFields | undefined =>
  PRESENTATION_FIELDS_BY_SKILL_ID.get(skillId.trim().toLocaleLowerCase())
