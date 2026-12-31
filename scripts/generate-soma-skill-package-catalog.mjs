#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const manifestPath = path.join(root, 'resources/skills/manifest.json')
const marketplacePath = path.join(root, 'resources/skills/marketplace-skills.json')
const definitionsPath = path.join(root, 'resources/skills/package-definitions.json')
const assignmentsPath = path.join(root, 'resources/skills/package-assignments.json')
const coreIdsPath = path.join(root, 'src/shared/soma-skill-core-ids.json')
const bundledPackageManifestPath = path.join(root, 'resources/skill-packages/manifest.json')
const phasesPath = path.join(root, 'resources/skills/soma-skill-phases.json')
const outputPath = path.join(root, 'src/shared/soma-skill-packages.generated.ts')
const jsonOutputPath = path.join(root, 'resources/skills/package-catalog.json')
const check = process.argv.includes('--check')

// The generation date is metadata, not catalog content. Ignore it when checking freshness so a
// new calendar day does not fail CI or force a no-op regeneration commit.
const withoutGeneratedAt = (value) =>
  value.replace(/"generatedAt": "[^"]*"/g, '"generatedAt": "<ignored>"')

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
const marketplace = JSON.parse(readFileSync(marketplacePath, 'utf8'))
const definitions = JSON.parse(readFileSync(definitionsPath, 'utf8'))
const assignments = JSON.parse(readFileSync(assignmentsPath, 'utf8'))
const coreIds = JSON.parse(readFileSync(coreIdsPath, 'utf8'))
const bundledPackageManifest = JSON.parse(readFileSync(bundledPackageManifestPath, 'utf8'))
const phaseCatalog = JSON.parse(readFileSync(phasesPath, 'utf8')).phases
const phaseOrder = ['acquire', 'qc', 'analyze', 'interpret', 'validate', 'report']
if (!Array.isArray(manifest.skills) || manifest.skills.length === 0) {
  throw new Error('resources/skills/manifest.json contains no Skills.')
}
if (!Array.isArray(coreIds) || coreIds.length === 0) {
  throw new Error('src/shared/soma-skill-core-ids.json contains no core Skill ids.')
}
if (![1, 2].includes(definitions.schemaVersion) || !Array.isArray(definitions.packages)) {
  throw new Error('Skill package definitions are invalid.')
}

const coreIdSet = new Set(coreIds)
const manifestIds = new Set(manifest.skills.map((skill) => skill.id))
for (const id of coreIdSet) {
  if (!manifestIds.has(id)) throw new Error(`Core Skill is missing from the manifest: ${id}`)
}

// This catalog describes locally installable/bundled Skills. Marketplace-only listings
// belong to the signed cloud catalog and must not be counted as local Skills.
const marketplaceSkills = marketplace.skills
  .filter((skill) => existsSync(path.join(root, 'resources/skills', skill.id, 'SKILL.md')))
  .map((skill) => ({
    id: skill.id,
    name: skill.name,
    domainId: skill.domainId,
    subjectId: skill.subjectId,
    directionId: skill.directionId
  }))
const duplicateMarketplaceIds = marketplaceSkills.filter((skill) => manifestIds.has(skill.id))
if (duplicateMarketplaceIds.length > 0) {
  throw new Error(
    `Marketplace Skills duplicate manifest entries: ${duplicateMarketplaceIds
      .map((skill) => skill.id)
      .join(', ')}`
  )
}
const allSkills = [...manifest.skills, ...marketplaceSkills]
const nonCoreSkills = allSkills.filter((skill) => !coreIdSet.has(skill.id))
const skillsById = new Map(allSkills.map((skill) => [skill.id, skill]))

const phaseOf = (skillId) => phaseCatalog[skillId]?.phase ?? 'analyze'
const phaseCountsFor = (skillIds) => {
  const counts = Object.fromEntries(phaseOrder.map((phase) => [phase, 0]))
  for (const skillId of skillIds) counts[phaseOf(skillId)] += 1
  return counts
}
// Workflows are authored product content. The generator must never invent a route by taking the
// next Skill in a phase bucket: that is how a genome package ended up with primer design as its
// acquisition step. Missing routes stay missing, and unverified routes stay labelled `authored`.
const workflowsFor = (definition) => definition.workflows ?? []
const assertWorkflow = (definition, workflow, skillIdSet) => {
  if (
    !workflow.id ||
    !workflow.name ||
    !Array.isArray(workflow.steps) ||
    workflow.steps.length < 4
  ) {
    throw new Error(`Invalid workflow in ${definition.id}: ${workflow.id ?? '<missing>'}`)
  }
  const status = workflow.status ?? 'authored'
  if (!['authored', 'verified', 'draft'].includes(status)) {
    throw new Error(`Invalid workflow status ${status} in ${definition.id}:${workflow.id}`)
  }
  if (status === 'verified') {
    if (!workflow.evidencePath || !existsSync(path.resolve(root, workflow.evidencePath))) {
      throw new Error(
        `Workflow ${workflow.id} claims verified but its evidencePath does not exist: ${workflow.evidencePath ?? '<missing>'}`
      )
    }
  }
  for (const step of workflow.steps) {
    if (!phaseOrder.includes(step.phase))
      throw new Error(`Invalid phase ${step.phase} in ${definition.id}`)
    if (!skillIdSet.has(step.skillId)) {
      throw new Error(`Workflow ${workflow.id} references an unassigned Skill: ${step.skillId}`)
    }
    if (!step.why || String(step.why).trim().length < 8) {
      throw new Error(`Workflow ${workflow.id} step ${step.skillId} has no authored reason`)
    }
  }
}

const bundledPackageBytes = bundledPackageManifest.packages ?? {}
const sizePackage = (skillIds) => {
  let sizeBytes = 0
  let remoteSkillCount = 0
  for (const skillId of skillIds) {
    const bundled = bundledPackageBytes[skillId]
    if (bundled && Number.isSafeInteger(bundled.bytes) && bundled.bytes > 0) {
      sizeBytes += bundled.bytes
    } else {
      remoteSkillCount += 1
    }
  }
  return { sizeBytes, remoteSkillCount }
}

const claimed = new Map()
const packages = definitions.packages.map((definition) => {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(definition.id)) {
    throw new Error(`Invalid Skill package id: ${definition.id}`)
  }
  const assignment = assignments[definition.id]
  if (!Array.isArray(assignment) || assignment.length === 0) {
    throw new Error(`Skill package has no assignment: ${definition.id}`)
  }
  if (definition.skillIds !== undefined) {
    if (!Array.isArray(definition.skillIds)) {
      throw new Error(
        `Skill package definitions contain a non-array skillIds field: ${definition.id}`
      )
    }
    const declaredSkills = [...definition.skillIds].sort()
    const assignedSkills = [...assignment].sort()
    if (
      declaredSkills.length !== assignedSkills.length ||
      declaredSkills.some((skillId, index) => skillId !== assignedSkills[index])
    ) {
      throw new Error(
        `Skill package ${definition.id} has a stale skillIds field; update package-assignments.json and package-definitions.json together.`
      )
    }
  }
  const skillIds = []
  const subjectLabels = new Set()
  for (const skillId of assignment) {
    const skill = skillsById.get(skillId)
    if (!skill) {
      throw new Error(`Skill package ${definition.id} references a missing Skill: ${skillId}`)
    }
    if (coreIdSet.has(skillId)) {
      throw new Error(`Skill package ${definition.id} must not repeat a core Skill: ${skillId}`)
    }
    if (claimed.has(skillId)) {
      throw new Error(
        `Skill ${skillId} appears in both ${claimed.get(skillId)} and ${definition.id}.`
      )
    }
    claimed.set(skillId, definition.id)
    skillIds.push(skillId)
    subjectLabels.add(`${skill.domainId}/${skill.subjectId}`)
  }
  skillIds.sort((left, right) => left.localeCompare(right))
  if (skillIds.length < 6 || skillIds.length > 80) {
    throw new Error(`Skill package ${definition.id} has ${skillIds.length} Skills; expected 6-80.`)
  }
  const phaseCounts = phaseCountsFor(skillIds)
  if (Object.values(phaseCounts).filter((count) => count > 0).length < 3) {
    throw new Error(`Skill package ${definition.id} spans fewer than three research phases.`)
  }
  const workflows = workflowsFor(definition)
  const skillIdSet = new Set(skillIds)
  for (const workflow of workflows) assertWorkflow(definition, workflow, skillIdSet)
  const verifiedWorkflowCount = workflows.filter(
    (workflow) => (workflow.status ?? 'authored') === 'verified'
  ).length
  const authoredWorkflowCount = workflows.filter(
    (workflow) => (workflow.status ?? 'authored') === 'authored'
  ).length
  return {
    id: definition.id,
    number: definition.number,
    name: definition.name,
    englishName: definition.englishName,
    description: definition.description,
    domainId: definition.domainId,
    packageKind: definition.packageKind ?? 'guided',
    aliases: definition.aliases ?? [],
    subjects: [...subjectLabels].sort(),
    skillIds,
    count: skillIds.length,
    ...sizePackage(skillIds),
    phaseCounts,
    workflows,
    verification: {
      status:
        verifiedWorkflowCount > 0
          ? 'workflow-verified'
          : workflows.length > 0
            ? 'authored'
            : 'reference',
      verifiedWorkflowCount,
      authoredWorkflowCount
    },
    release: {
      version: definitions.catalogVersion,
      channel: 'stable',
      publisher: 'Soma',
      verification: 'soma-published'
    }
  }
})

const extraPackageIds = Object.keys(assignments).filter(
  (packageId) => !definitions.packages.some((definition) => definition.id === packageId)
)
if (extraPackageIds.length > 0) {
  throw new Error(`Skill assignments reference unknown packages: ${extraPackageIds.join(', ')}`)
}

const missing = nonCoreSkills.filter((skill) => !claimed.has(skill.id))
if (missing.length > 0) {
  throw new Error(
    `Skill package catalog is incomplete; ${missing.length} Skills are unassigned: ${missing
      .slice(0, 8)
      .map((skill) => skill.id)
      .join(', ')}`
  )
}
const packageSkillCount = packages.reduce((total, item) => total + item.count, 0)
if (packageSkillCount !== nonCoreSkills.length) {
  throw new Error(
    `Skill package catalog covers ${packageSkillCount} Skills, expected ${nonCoreSkills.length}.`
  )
}
if (new Set(packages.map((item) => item.id)).size !== packages.length) {
  throw new Error('Skill package ids must be unique.')
}

const catalog = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString().slice(0, 10),
  catalogVersion: definitions.catalogVersion,
  publisher: 'Soma',
  verification: 'soma-published',
  totals: {
    skills: allSkills.length,
    core: coreIds.length,
    packages: packages.length,
    onDemandSkills: nonCoreSkills.length
  },
  basePackage: {
    id: definitions.basePackage.id,
    number: '00',
    name: definitions.basePackage.name,
    englishName: definitions.basePackage.englishName,
    description: definitions.basePackage.description,
    domainId: 'all',
    packageKind: 'reference',
    aliases: [],
    subjects: ['core'],
    skillIds: [...coreIds].sort((left, right) => left.localeCompare(right)),
    count: coreIds.length,
    // Included with every install; it is never downloaded through the package installer.
    sizeBytes: 0,
    remoteSkillCount: 0,
    phaseCounts: phaseCountsFor(coreIds),
    workflows: [],
    verification: {
      status: 'reference',
      verifiedWorkflowCount: 0,
      authoredWorkflowCount: 0
    },
    includedByDefault: true,
    release: {
      version: definitions.catalogVersion,
      channel: 'stable',
      publisher: 'Soma',
      verification: 'soma-published'
    }
  },
  packages
}

// Regeneration is idempotent. Keep the published date when nothing but the calendar day changed,
// so a routine verification or rebuild does not create a no-op catalog commit.
if (!check && existsSync(jsonOutputPath)) {
  const previousJson = readFileSync(jsonOutputPath, 'utf8')
  const candidateJson = JSON.stringify(catalog, null, 2) + '\n'
  if (withoutGeneratedAt(previousJson) === withoutGeneratedAt(candidateJson)) {
    const previousGeneratedAt = /"generatedAt": "([^"]*)"/u.exec(previousJson)?.[1]
    if (previousGeneratedAt) catalog.generatedAt = previousGeneratedAt
  }
}

const content = `// Generated by scripts/generate-soma-skill-package-catalog.mjs. Do not edit by hand.\n\nexport type SomaSkillPhase = 'acquire' | 'qc' | 'analyze' | 'interpret' | 'validate' | 'report'\n\nexport type SomaSkillWorkflowStep = Readonly<{\n  phase: SomaSkillPhase\n  skillId: string\n  why?: string\n}>\n\nexport type SomaSkillWorkflow = Readonly<{\n  id: string\n  name: string\n  description: string\n  status?: 'authored' | 'verified' | 'draft'\n  evidencePath?: string\n  steps: readonly SomaSkillWorkflowStep[]\n}>\n\nexport type SomaSkillPackageRelease = Readonly<{\n  version: string\n  channel: 'stable'\n  publisher: string\n  verification: 'soma-published'\n}>\n\nexport type SomaSkillPackage = Readonly<{\n  id: string\n  number: string\n  name: string\n  englishName: string\n  description: string\n  domainId: string\n  packageKind?: 'executable' | 'guided' | 'reference'\n  aliases: readonly string[]\n  subjects: readonly string[]\n  skillIds: readonly string[]\n  count: number\n  sizeBytes: number\n  remoteSkillCount: number\n  phaseCounts: Readonly<Record<SomaSkillPhase, number>>\n  workflows: readonly SomaSkillWorkflow[]\n  verification?: Readonly<{\n    status: 'workflow-verified' | 'authored' | 'reference'\n    verifiedWorkflowCount: number\n    authoredWorkflowCount: number\n  }>\n  release: SomaSkillPackageRelease\n}>\n\nexport type SomaSkillPackageCatalog = Readonly<{\n  schemaVersion: 1\n  generatedAt: string\n  catalogVersion: string\n  publisher: string\n  verification: 'soma-published'\n  totals: Readonly<{\n    skills: number\n    core: number\n    packages: number\n    onDemandSkills: number\n  }>\n  basePackage: SomaSkillPackage & Readonly<{ includedByDefault: true }>\n  packages: readonly SomaSkillPackage[]\n}>\n\nexport const SOMA_SKILL_PACKAGE_CATALOG = ${JSON.stringify(
  catalog,
  null,
  2
)} as const satisfies SomaSkillPackageCatalog\n`
const jsonContent = JSON.stringify(catalog, null, 2) + '\n'

if (check) {
  if (withoutGeneratedAt(readFileSync(outputPath, 'utf8')) !== withoutGeneratedAt(content)) {
    throw new Error('Skill package catalog is stale; run generate:soma-skill-packages-catalog.')
  }
  if (
    withoutGeneratedAt(readFileSync(jsonOutputPath, 'utf8')) !== withoutGeneratedAt(jsonContent)
  ) {
    throw new Error('Skill package JSON is stale; run generate:soma-skill-packages-catalog.')
  }
} else {
  writeFileSync(outputPath, content, 'utf8')
  writeFileSync(jsonOutputPath, jsonContent, 'utf8')
}

console.log(
  `${check ? 'Checked' : 'Generated'} install groups covering ${packageSkillCount} on-demand Skills.`
)
