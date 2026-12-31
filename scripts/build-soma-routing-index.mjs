#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const groupsPath = path.join(root, 'resources', 'cloud-skills', 'groups.json')
const skillsPath = path.join(root, 'resources', 'cloud-skills', 'all-skills.json')
const outputPath = path.join(root, 'resources', 'skills', 'routing-index.json')
const check = process.argv.includes('--check')

const EXPECTED_GROUPS = 37
const EXPECTED_SKILLS = 1072
const MIN_KEYWORDS = 5
const MAX_KEYWORDS = 10

// Terms that are true of almost every Skill. They are useful inside a description but useless as
// group-level recall cues: one generic word would boost every member of a broad group and crowd
// real matches out of the 128-candidate window.
const GENERIC_KEYWORDS = new Set([
  '分析',
  '数据',
  '科研',
  '工作',
  '研究',
  '方法',
  '流程',
  '工具',
  '平台',
  '模型',
  '结果',
  '报告',
  '实验',
  '设计',
  '应用',
  '处理',
  '构建',
  '评估',
  '检测',
  '管理',
  '生成',
  '预测'
])

const STOPWORDS = new Set([
  '一个',
  '一组',
  '不同',
  '以及',
  '使用',
  '用户',
  '相应',
  '相关',
  '通过',
  '进行',
  '任务',
  '场景',
  '方法',
  '工具',
  '支持',
  '提供',
  '包括',
  '可以',
  '完成',
  '需要',
  '用于',
  '技能',
  '创建',
  '整理',
  // ICU still splits a few compounds into the wrong dictionary word (特异性 -> 异性), so the
  // clear artifacts plus discourse filler are denied explicitly.
  '中性',
  '异性',
  '不成',
  '只在',
  '并从',
  '哪个',
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'bio',
  'by',
  'can',
  'for',
  'from',
  'if',
  'in',
  'is',
  'it',
  'its',
  'may',
  'no',
  'not',
  'of',
  'on',
  'or',
  'os',
  'skill',
  'skills',
  'soma',
  'task',
  'that',
  'the',
  'this',
  'to',
  'tool',
  'tools',
  'use',
  'used',
  'user',
  'users',
  'using',
  'when',
  'with'
])

const latinTokenPattern = /[A-Za-z][A-Za-z0-9+#]*(?:[-.][A-Za-z0-9+#]+)*/gu
const segmenter = new Intl.Segmenter('zh-Hans', { granularity: 'word' })

const normalize = (value) => value.normalize('NFKC')

const hanTerms = (text, weight, counts) => {
  const normalized = normalize(text)
  for (const entry of segmenter.segment(normalized)) {
    const term = entry.segment
    if (!entry.isWordLike || term.length < 2) continue
    if (!/\p{Script=Han}/u.test(term)) continue
    if (STOPWORDS.has(term)) continue
    counts.set(term, (counts.get(term) ?? 0) + weight * 12)
  }
}

const latinTerms = (text, weight, counts) => {
  for (const match of normalize(text).match(latinTokenPattern) ?? []) {
    const term = match.toLowerCase().replace(/[.]+$/u, '')
    if (term.length < 2 || /^\d+$/u.test(term) || STOPWORDS.has(term)) continue
    counts.set(term, (counts.get(term) ?? 0) + weight * 8)
  }
}

const addText = (text, weight, counts) => {
  hanTerms(text, weight, counts)
  latinTerms(text, weight, counts)
}

const buildGroupCounts = (group, skillsById) => {
  const counts = new Map()
  const skillNameWords = new Map()
  addText(group.name, 4, counts)
  addText(group.description, 2, counts)
  for (const skillId of group.skillIds) {
    const skill = skillsById.get(skillId)
    if (!skill) continue
    addText(skill.name, 3, counts)
    addText(skill.description, 1, counts)
    for (const entry of segmenter.segment(normalize(skill.name))) {
      const word = entry.segment
      if (!entry.isWordLike || word.length < 2) continue
      if (!/\p{Script=Han}/u.test(word)) continue
      if (STOPWORDS.has(word)) continue
      skillNameWords.set(word, (skillNameWords.get(word) ?? 0) + 1)
    }
    for (const part of skill.id.split(/[-_]+/u)) {
      if (part.length < 2 || /^\d+$/u.test(part) || STOPWORDS.has(part)) continue
      counts.set(part, (counts.get(part) ?? 0) + 6)
    }
  }
  return { counts, skillNameWords }
}

const selectKeywords = (counts, skillNameWords, documentFrequency, groupCount) => {
  const ranked = [...counts.entries()]
    .map(([term, tf]) => {
      const df = documentFrequency.get(term) ?? 1
      const idf = Math.log((groupCount + 1) / (df + 1)) + 1
      // Sublinear TF keeps one group from winning every slot with a phrase repeated across its
      // member Skill names; IDF still favors terms unique to this group.
      return { term, score: Math.log1p(tf) * idf }
    })
    .sort((left, right) => right.score - left.score || (left.term < right.term ? -1 : 1))

  const isHan = (term) => /\p{Script=Han}/u.test(term)
  const selected = []
  for (const { term } of ranked) {
    if (selected.length === MAX_KEYWORDS) break
    if (selected.includes(term)) continue
    if (isHan(term)) {
      const nested = selected.some(
        (entry) => isHan(entry) && (entry.includes(term) || term.includes(entry))
      )
      if (nested) continue
    }
    selected.push(term)
  }
  if (selected.length < MIN_KEYWORDS) {
    // Skip-only Han fragments never reach the keyword list, so short groups fall back to whole
    // words taken from their member Skill names before anything is truncated.
    const padding = [...skillNameWords.entries()].sort(
      ([leftTerm, leftCount], [rightTerm, rightCount]) =>
        rightCount - leftCount || (leftTerm < rightTerm ? -1 : 1)
    )
    for (const [term] of padding) {
      if (selected.length === MAX_KEYWORDS) break
      if (selected.includes(term)) continue
      if (isHan(term)) {
        const nested = selected.some(
          (entry) => isHan(entry) && (entry.includes(term) || term.includes(entry))
        )
        if (nested) continue
      }
      selected.push(term)
    }
  }
  return selected
}

const curatedKeywords = (group) => {
  if (!Array.isArray(group.keywords)) return []
  const seen = new Set()
  const selected = []
  for (const raw of group.keywords) {
    if (typeof raw !== 'string') continue
    const term = raw.trim()
    if (term.length < 2 || seen.has(term) || STOPWORDS.has(term)) continue
    seen.add(term)
    selected.push(term)
    if (selected.length === MAX_KEYWORDS) break
  }
  return selected
}

const readJson = (filePath) => JSON.parse(fs.readFileSync(filePath, 'utf8'))

const groupsDocument = readJson(groupsPath)
const skillsDocument = readJson(skillsPath)
const groups = groupsDocument.groups ?? []
const skills = skillsDocument.skills ?? []
const skillsById = new Map(skills.map((skill) => [skill.id, skill]))

const failures = []
const warnings = []
const allSkillIds = new Set(skills.map((skill) => skill.id))
const union = new Set()
for (const group of groups) {
  if (!Array.isArray(group.skillIds) || group.skillIds.length === 0) {
    failures.push(`group ${group.id} has no skills`)
    continue
  }
  for (const skillId of group.skillIds) union.add(skillId)
}
if (groups.length !== EXPECTED_GROUPS) {
  failures.push(`expected ${EXPECTED_GROUPS} groups, found ${groups.length}`)
}
if (skills.length !== EXPECTED_SKILLS) {
  failures.push(`expected ${EXPECTED_SKILLS} skills, found ${skills.length}`)
}
if (union.size !== EXPECTED_SKILLS) {
  failures.push(`expected union of ${EXPECTED_SKILLS} skills, found ${union.size}`)
}
for (const skillId of allSkillIds) {
  if (!union.has(skillId)) failures.push(`skill ${skillId} is not assigned to any group`)
}

const rawCounts = new Map(groups.map((group) => [group.id, buildGroupCounts(group, skillsById)]))
const documentFrequency = new Map()
for (const { counts } of rawCounts.values()) {
  for (const term of counts.keys()) {
    documentFrequency.set(term, (documentFrequency.get(term) ?? 0) + 1)
  }
}

const indexGroups = groups.map((group) => {
  const { counts, skillNameWords } = rawCounts.get(group.id)
  const curated = curatedKeywords(group)
  const keywords =
    curated.length >= MIN_KEYWORDS
      ? curated
      : selectKeywords(counts, skillNameWords, documentFrequency, groups.length).filter(
          (term) => !GENERIC_KEYWORDS.has(term)
        )
  // Too few keywords only narrows routing recall, so it stays a warning; overflowing the cap
  // means selection is broken and still fails the build.
  if (keywords.length < MIN_KEYWORDS) {
    warnings.push(`group ${group.id} produced ${keywords.length} keywords (want ${MIN_KEYWORDS}+)`)
  }
  if (keywords.length > MAX_KEYWORDS) {
    failures.push(`group ${group.id} produced ${keywords.length} keywords (max ${MAX_KEYWORDS})`)
  }
  return {
    id: group.id,
    name: group.name,
    category: group.category,
    keywords,
    skillIds: group.skillIds
  }
})

if (failures.length > 0) {
  console.error('SOMA routing index check failed:')
  for (const failure of failures) console.error(`- ${failure}`)
  process.exit(1)
}
for (const warning of warnings) console.warn(`SOMA routing index warning: ${warning}`)

const output = {
  version: 1,
  source: 'resources/cloud-skills/groups.json',
  generatedAt: groupsDocument.generatedAt ?? new Date().toISOString(),
  groups: indexGroups
}
const serialized = `${JSON.stringify(output, null, 2)}\n`

if (check) {
  const existing = fs.existsSync(outputPath) ? fs.readFileSync(outputPath, 'utf8') : ''
  if (existing !== serialized) {
    console.error(`SOMA routing index is stale: ${path.relative(root, outputPath)}`)
    process.exit(1)
  }
} else {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true })
  fs.writeFileSync(outputPath, serialized, 'utf8')
}

console.log(
  JSON.stringify(
    {
      check,
      groups: indexGroups.length,
      union: union.size,
      keywordsMin: Math.min(...indexGroups.map((group) => group.keywords.length)),
      keywordsMax: Math.max(...indexGroups.map((group) => group.keywords.length)),
      keywordWarnings: warnings.length,
      output: path.relative(root, outputPath)
    },
    null,
    2
  )
)
