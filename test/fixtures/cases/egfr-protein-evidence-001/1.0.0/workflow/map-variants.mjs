#!/usr/bin/env node
import { join } from 'node:path'
import process from 'node:process'

import {
  assert,
  caseId,
  projectRoot,
  readJson,
  round,
  toCsv,
  writeJson,
  writeText
} from './shared.mjs'

const countBy = (rows, key) => {
  const counts = {}
  for (const row of rows) {
    const value = String(row[key])
    counts[value] = (counts[value] ?? 0) + 1
  }
  return counts
}

const main = async () => {
  const uniprot = await readJson(join(projectRoot, 'data', 'cache', 'P00533.json'))
  const domainMap = await readJson(join(projectRoot, 'results', 'annotation', 'egfr-domain-map.json'))
  const plddt = await readJson(join(projectRoot, 'results', 'structure', 'egfr-plddt-residues.json'))
  const plddtByPosition = new Map(plddt.residues.map((row) => [row.position, row.plddt]))
  const experimental = new Set(domainMap.experimentalResidues)
  const variants = uniprot.features.filter((feature) => feature.type === 'Natural variant')
  assert(variants.length === 40, `Expected 40 UniProt Natural variant records, found ${variants.length}.`)

  const rows = variants.map((feature) => {
    const position = feature.location.start.value
    const end = feature.location.end.value
    const description = feature.description ?? ''
    const overlappingDomains = domainMap.domains.filter(
      (domain) => position <= domain.end && end >= domain.start
    )
    const observedStructures = domainMap.experimentalStructures
      .filter((structure) => structure.observedResidues.some((residue) => residue >= position && residue <= end))
      .map((structure) => structure.id)
    return {
      feature_id: feature.featureId ?? null,
      position,
      end,
      original_sequence: feature.alternativeSequence?.originalSequence ?? '',
      alternative_sequences: (feature.alternativeSequence?.alternativeSequences ?? []).join(';'),
      uniprot_description: description,
      has_dbsnp_reference: /dbSNP/iu.test(description),
      has_somatic_mutation_phrase: /somatic mutation/iu.test(description),
      has_cancer_sample_phrase: /cancer|carcinoma|tumor/iu.test(description),
      has_functional_effect_phrase: /activity|activation|autophosphorylation|localization|palmitoylation|kinase/iu.test(description),
      overlapping_domains: overlappingDomains.map((domain) => domain.id).join(';') || 'outside-curated-regions',
      experimentally_observed: experimental.has(position),
      experimental_structures: observedStructures.join(';'),
      plddt: plddtByPosition.get(position) ?? null
    }
  })

  assert(rows.every((row) => row.position >= 1 && row.position <= 1210), 'A variant lies outside EGFR.')
  assert(rows.every((row) => row.plddt !== null), 'A variant position has no AlphaFold residue.')

  const positionCounts = new Map()
  for (const row of rows) {
    const current = positionCounts.get(row.position) ?? { position: row.position, count: 0, plddt: row.plddt }
    current.count += 1
    positionCounts.set(row.position, current)
  }
  const topPositions = [...positionCounts.values()]
    .sort((left, right) => right.count - left.count || left.position - right.position)
    .slice(0, 12)
    .map((row) => ({ ...row, plddt: round(row.plddt, 2) }))

  const summary = {
    schemaVersion: 1,
    caseId,
    generatedAt: new Date().toISOString(),
    naturalVariantCount: rows.length,
    positionsWithVariants: positionCounts.size,
    experimentallyObservedCount: rows.filter((row) => row.experimentally_observed).length,
    predictionOnlyCount: rows.filter((row) => !row.experimentally_observed).length,
    domainCounts: countBy(rows, 'overlapping_domains'),
    plddtBandCounts: rows.reduce((counts, row) => {
      const band = row.plddt >= 90 ? 'very-high' : row.plddt >= 70 ? 'confident' : row.plddt >= 50 ? 'low' : 'very-low'
      counts[band] = (counts[band] ?? 0) + 1
      return counts
    }, {}),
    flagCounts: {
      dbsnpReference: rows.filter((row) => row.has_dbsnp_reference).length,
      somaticMutationPhrase: rows.filter((row) => row.has_somatic_mutation_phrase).length,
      cancerSamplePhrase: rows.filter((row) => row.has_cancer_sample_phrase).length,
      functionalEffectPhrase: rows.filter((row) => row.has_functional_effect_phrase).length
    },
    topPositions,
    caveat: 'Raw UniProt descriptions are retained for provenance. Their cancer, activity or drug wording is not reclassified here and is not evidence of pathogenicity, diagnosis, prognosis or treatment response.'
  }

  await writeJson(join(projectRoot, 'results', 'variants', 'egfr-variant-context.json'), {
    schemaVersion: 1,
    caseId,
    variants: rows
  })
  await writeText(
    join(projectRoot, 'results', 'variants', 'egfr-variant-context.csv'),
    toCsv(
      [
        'feature_id',
        'position',
        'end',
        'original_sequence',
        'alternative_sequences',
        'uniprot_description',
        'overlapping_domains',
        'experimentally_observed',
        'experimental_structures',
        'plddt',
        'has_dbsnp_reference',
        'has_somatic_mutation_phrase',
        'has_cancer_sample_phrase',
        'has_functional_effect_phrase'
      ],
      rows
    )
  )
  await writeJson(join(projectRoot, 'results', 'variants', 'egfr-variant-summary.json'), summary)

  process.stdout.write(
    `${JSON.stringify({
      status: 'passed',
      caseId,
      naturalVariantCount: rows.length,
      positionsWithVariants: positionCounts.size,
      experimentallyObservedCount: summary.experimentallyObservedCount,
      predictionOnlyCount: summary.predictionOnlyCount
    })}\n`
  )
}

main().catch((error) => {
  process.stderr.write(`${JSON.stringify({ status: 'failed', caseId, message: String(error?.message ?? error) })}\n`)
  process.exitCode = 1
})
