#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const marketplacePath = path.join(root, 'resources', 'skills', 'marketplace-skills.json')
const assignmentsPath = path.join(root, 'resources', 'skills', 'package-assignments.json')

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
const writeJson = (file, value) => {
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
}

const marketplace = readJson(marketplacePath)
const assignments = readJson(assignmentsPath)
const catalogOnlyIds = new Set(marketplace.skills.map((skill) => skill.id))

for (const [packageId, skillIds] of Object.entries(assignments)) {
  assignments[packageId] = skillIds.filter((skillId) => !catalogOnlyIds.has(skillId))
}

// 学术写作包只剩 5 个本地技能；从证据综合包移入 3 个写作/评价类技能，
// 使该包达到最小规模，同时不改变技能本身的独立实体。
const academicWritingMoves = [
  'citation-management',
  'scholar-evaluation',
  'scientific-critical-thinking'
]
for (const skillId of academicWritingMoves) {
  for (const packageId of Object.keys(assignments)) {
    assignments[packageId] = assignments[packageId].filter((candidate) => candidate !== skillId)
  }
  assignments['academic-writing-dissemination'].push(skillId)
}

for (const [packageId, skillIds] of Object.entries(assignments)) {
  const unique = [...new Set(skillIds)]
  if (unique.length !== skillIds.length) {
    throw new Error(`Package ${packageId} contains duplicate skill ids after pruning.`)
  }
  assignments[packageId] = unique
}

const remainingCatalogIds = Object.values(assignments)
  .flat()
  .filter((skillId) => catalogOnlyIds.has(skillId))
if (remainingCatalogIds.length > 0) {
  throw new Error(`Marketplace-only skills remain assigned: ${remainingCatalogIds.join(', ')}`)
}

writeJson(marketplacePath, {
  ...marketplace,
  generatedAt: new Date().toISOString().slice(0, 10),
  skills: []
})
writeJson(assignmentsPath, assignments)

console.log(
  JSON.stringify(
    {
      removedCatalogOnlySkills: catalogOnlyIds.size,
      academicWritingMoves,
      packages: Object.keys(assignments).length,
      assignedSkills: Object.values(assignments).flat().length
    },
    null,
    2
  )
)
