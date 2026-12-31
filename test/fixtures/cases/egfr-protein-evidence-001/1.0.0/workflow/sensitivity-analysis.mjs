#!/usr/bin/env node
import { join } from 'node:path'
import process from 'node:process'

import {
  assert,
  caseId,
  gradeDomain,
  projectRoot,
  readJson,
  readVariables,
  toCsv,
  writeJson,
  writeText
} from './shared.mjs'

const main = async () => {
  const variables = await readVariables({
    'plddt-threshold': 70,
    'min-resolved-fraction': 0.5
  })
  const confidence = await readJson(join(projectRoot, 'results', 'structure', 'egfr-domain-confidence.json'))
  const plddtThresholds = [50, 70, 90]
  const coverageThresholds = [0.25, 0.5, 0.75]
  const rawRows = []

  for (const plddtThreshold of plddtThresholds) {
    for (const minimumCoverage of coverageThresholds) {
      const grades = confidence.domains.map((domain) => ({
        id: domain.domain_id,
        grade: gradeDomain(domain, plddtThreshold, minimumCoverage)
      }))
      const counts = { A: 0, B: 0, C: 0, D: 0 }
      for (const entry of grades) counts[entry.grade] += 1
      rawRows.push({
        scenario_id: `plddt-${plddtThreshold}-coverage-${String(minimumCoverage).replace('.', '-')}`,
        plddt_threshold: plddtThreshold,
        minimum_coverage: minimumCoverage,
        grade_map: Object.fromEntries(grades.map((entry) => [entry.id, entry.grade])),
        grade_a_domains: grades.filter((entry) => entry.grade === 'A').map((entry) => entry.id).join(';'),
        grade_b_domains: grades.filter((entry) => entry.grade === 'B').map((entry) => entry.id).join(';'),
        grade_c_domains: grades.filter((entry) => entry.grade === 'C').map((entry) => entry.id).join(';'),
        grade_d_domains: grades.filter((entry) => entry.grade === 'D').map((entry) => entry.id).join(';'),
        grade_a_count: counts.A,
        grade_b_count: counts.B,
        grade_c_count: counts.C,
        grade_d_count: counts.D,
        baseline:
          plddtThreshold === Number(variables['plddt-threshold']) &&
          minimumCoverage === Number(variables['min-resolved-fraction'])
      })
    }
  }

  const baseline = rawRows.find((row) => row.baseline)
  assert(baseline, 'The configured variable values are not on the sensitivity grid.')
  const rows = rawRows.map((row) => ({
    ...row,
    changed_domains_vs_baseline: Object.keys(row.grade_map).filter(
      (domainId) => row.grade_map[domainId] !== baseline.grade_map[domainId]
    ).length
  }))

  const domainIds = confidence.domains.map((domain) => domain.domain_id)
  const alwaysA = domainIds.filter((domainId) => rows.every((row) => row.grade_map[domainId] === 'A'))
  const neverA = domainIds.filter((domainId) => rows.every((row) => row.grade_map[domainId] !== 'A'))
  const gradeACounts = rows.map((row) => row.grade_a_count)

  const summary = {
    schemaVersion: 1,
    caseId,
    generatedAt: new Date().toISOString(),
    status: 'passed',
    variables: {
      'plddt-threshold': Number(variables['plddt-threshold']),
      'min-resolved-fraction': Number(variables['min-resolved-fraction'])
    },
    grid: {
      plddtThresholds,
      coverageThresholds,
      minimumStructuresForGradeA: 2
    },
    scenarioCount: rows.length,
    baseline: {
      ...baseline,
      grade_map: undefined
    },
    gradeACountRange: {
      min: Math.min(...gradeACounts),
      max: Math.max(...gradeACounts)
    },
    alwaysGradeAAcrossScenarios: alwaysA,
    neverGradeAAcrossScenarios: neverA,
    maximumGradeChangesAcrossGrid: Math.max(...rows.map((row) => row.changed_domains_vs_baseline)),
    interpretation:
      'This is a structural-evidence threshold sensitivity analysis only. It does not reclassify variants, establish pathogenicity or support clinical, treatment or target-priority conclusions.'
  }

  await writeText(
    join(projectRoot, 'results', 'validation', 'egfr-sensitivity.csv'),
    toCsv(
      [
        'scenario_id',
        'plddt_threshold',
        'minimum_coverage',
        'grade_a_domains',
        'grade_b_domains',
        'grade_c_domains',
        'grade_d_domains',
        'grade_a_count',
        'grade_b_count',
        'grade_c_count',
        'grade_d_count',
        'baseline',
        'changed_domains_vs_baseline'
      ],
      rows
    )
  )
  await writeJson(join(projectRoot, 'results', 'validation', 'egfr-sensitivity-summary.json'), summary)

  process.stdout.write(
    `${JSON.stringify({
      status: 'passed',
      caseId,
      scenarioCount: rows.length,
      baseline: {
        plddtThreshold: baseline.plddt_threshold,
        minimumCoverage: baseline.minimum_coverage
      },
      alwaysGradeAAcrossScenarios: alwaysA,
      gradeACountRange: summary.gradeACountRange
    })}\n`
  )
}

main().catch((error) => {
  process.stderr.write(`${JSON.stringify({ status: 'failed', caseId, message: String(error?.message ?? error) })}\n`)
  process.exitCode = 1
})
