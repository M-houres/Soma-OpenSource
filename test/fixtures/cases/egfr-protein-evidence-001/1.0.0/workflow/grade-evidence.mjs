#!/usr/bin/env node
import { join } from 'node:path'
import process from 'node:process'

import {
  caseId,
  gradeDomain,
  projectRoot,
  readJson,
  readVariables,
  round,
  toCsv,
  writeJson,
  writeText
} from './shared.mjs'

const main = async () => {
  const variables = await readVariables({
    'plddt-threshold': 70,
    'min-resolved-fraction': 0.5
  })
  const plddtThreshold = Number(variables['plddt-threshold'])
  const minimumCoverage = Number(variables['min-resolved-fraction'])
  const confidence = await readJson(join(projectRoot, 'results', 'structure', 'egfr-domain-confidence.json'))
  const variantMap = await readJson(join(projectRoot, 'results', 'variants', 'egfr-variant-context.json'))

  const domains = confidence.domains.map((domain) => {
    const grade = gradeDomain(domain, plddtThreshold, minimumCoverage)
    const coveragePass = domain.experimental_coverage_fraction >= minimumCoverage
    const confidencePass = domain.median_plddt >= plddtThreshold
    const multiStructurePass = domain.experimental_structure_count >= 2
    const relatedVariants = variantMap.variants.filter((variant) =>
      variant.overlapping_domains.split(';').includes(domain.domain_id)
    )
    return {
      domain_id: domain.domain_id,
      domain_name: domain.domain_name,
      start: domain.start,
      end: domain.end,
      median_plddt: domain.median_plddt,
      experimental_coverage_fraction: domain.experimental_coverage_fraction,
      experimental_structure_count: domain.experimental_structure_count,
      coverage_pass: coveragePass,
      confidence_pass: confidencePass,
      multi_structure_pass: multiStructurePass,
      grade,
      grade_label:
        grade === 'A'
          ? '多结构 + 实验覆盖 + 高预测置信'
          : grade === 'B'
            ? '单结构 + 实验覆盖 + 高预测置信'
            : grade === 'C'
              ? '部分结构证据'
              : '结构证据不足',
      variant_count: relatedVariants.length,
      experimentally_observed_variant_count: relatedVariants.filter((variant) => variant.experimentally_observed).length
    }
  })

  const domainGradeCounts = { A: 0, B: 0, C: 0, D: 0 }
  for (const domain of domains) domainGradeCounts[domain.grade] += 1

  const variantRows = variantMap.variants.map((variant) => {
    const tier = variant.experimentally_observed
      ? variant.plddt >= plddtThreshold
        ? 'direct-structure-high-confidence'
        : 'direct-structure-below-threshold'
      : variant.plddt >= plddtThreshold
        ? 'prediction-only-high-confidence'
        : 'prediction-only-below-threshold'
    return {
      feature_id: variant.feature_id,
      position: variant.position,
      overlapping_domains: variant.overlapping_domains,
      experimentally_observed: variant.experimentally_observed,
      experimental_structures: variant.experimental_structures,
      plddt: variant.plddt,
      structural_context_tier: tier
    }
  })

  const tierCounts = {}
  for (const variant of variantRows) {
    tierCounts[variant.structural_context_tier] = (tierCounts[variant.structural_context_tier] ?? 0) + 1
  }

  const output = {
    schemaVersion: 1,
    caseId,
    generatedAt: new Date().toISOString(),
    status: 'passed',
    variables: {
      'plddt-threshold': plddtThreshold,
      'min-resolved-fraction': minimumCoverage
    },
    gradingRule: {
      A: 'coverage >= threshold, median pLDDT >= threshold, and >= 2 experimental structures',
      B: 'coverage >= threshold and median pLDDT >= threshold, with one experimental structure',
      C: 'some experimental coverage or median pLDDT >= 50, without meeting A/B',
      D: 'no experimental coverage and median pLDDT < 50',
      boundary: 'Structural evidence only. Grades are not pathogenic, clinical, treatment-response or target-priority categories.'
    },
    gradeCounts: domainGradeCounts,
    domains: domains.map((domain) => ({ ...domain, experimental_coverage_fraction: round(domain.experimental_coverage_fraction, 4) })),
    variantStructuralTierCounts: tierCounts,
    caveat: 'A-D grades combine experimental coverage, AlphaFold pLDDT and the number of experimental structures. They are not ACMG/AMP classifications or clinical interpretations.'
  }

  await writeText(
    join(projectRoot, 'results', 'evidence', 'egfr-domain-grades.csv'),
    toCsv(
      [
        'domain_id',
        'domain_name',
        'start',
        'end',
        'median_plddt',
        'experimental_coverage_fraction',
        'experimental_structure_count',
        'coverage_pass',
        'confidence_pass',
        'multi_structure_pass',
        'grade',
        'grade_label',
        'variant_count',
        'experimentally_observed_variant_count'
      ],
      output.domains
    )
  )
  await writeJson(join(projectRoot, 'results', 'evidence', 'egfr-domain-grades.json'), output)
  await writeText(
    join(projectRoot, 'results', 'evidence', 'egfr-variant-tiers.csv'),
    toCsv(
      [
        'feature_id',
        'position',
        'overlapping_domains',
        'experimentally_observed',
        'experimental_structures',
        'plddt',
        'structural_context_tier'
      ],
      variantRows
    )
  )

  process.stdout.write(
    `${JSON.stringify({
      status: 'passed',
      caseId,
      plddtThreshold,
      minimumCoverage,
      gradeCounts: domainGradeCounts,
      variantStructuralTierCounts: tierCounts
    })}\n`
  )
}

main().catch((error) => {
  process.stderr.write(`${JSON.stringify({ status: 'failed', caseId, message: String(error?.message ?? error) })}\n`)
  process.exitCode = 1
})
