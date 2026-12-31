#!/usr/bin/env node
import { join } from 'node:path'
import process from 'node:process'

import {
  assert,
  caseId,
  confidenceBand,
  mean,
  median,
  projectRoot,
  readJson,
  readText,
  round,
  THREE_TO_ONE,
  toCsv,
  writeJson,
  writeText
} from './shared.mjs'

const parseAlphaFoldModel = (text) => {
  const residues = new Map()
  for (const line of text.split(/\r?\n/u)) {
    if (!line.startsWith('ATOM  ')) continue
    if (line.slice(12, 16).trim() !== 'CA') continue
    const position = Number.parseInt(line.slice(22, 26), 10)
    const residueName = line.slice(17, 20).trim()
    const aminoAcid = THREE_TO_ONE[residueName]
    const plddt = Number.parseFloat(line.slice(60, 66).trim())
    if (!Number.isFinite(position) || !aminoAcid || !Number.isFinite(plddt)) continue
    if (!residues.has(position)) {
      residues.set(position, { position, residueName, aminoAcid, plddt })
    }
  }
  return [...residues.values()].sort((left, right) => left.position - right.position)
}

const main = async () => {
  const uniprot = await readJson(join(projectRoot, 'data', 'cache', 'P00533.json'))
  const alphaFoldMetadata = (await readJson(join(projectRoot, 'data', 'cache', 'alphafold-P00533.json')))[0]
  const domainMap = await readJson(join(projectRoot, 'results', 'annotation', 'egfr-domain-map.json'))
  const modelText = await readText(join(projectRoot, 'data', 'cache', 'AF-P00533-F1-model_v6.pdb'))

  assert(uniprot.primaryAccession === 'P00533' && uniprot.sequence.length === 1210, 'Unexpected UniProt entry.')
  assert(alphaFoldMetadata.uniprotAccession === 'P00533', 'AlphaFold model has the wrong UniProt accession.')
  assert(alphaFoldMetadata.modelEntityId === 'AF-P00533-F1', 'Unexpected AlphaFold model entity.')
  assert(alphaFoldMetadata.latestVersion === 6, 'Unexpected AlphaFold model version.')
  assert(alphaFoldMetadata.uniprotSequence === uniprot.sequence.value, 'AlphaFold and UniProt sequences differ.')

  const residues = parseAlphaFoldModel(modelText)
  assert(residues.length === 1210, `Expected 1210 AlphaFold residues, found ${residues.length}.`)
  assert(residues[0].position === 1 && residues.at(-1).position === 1210, 'AlphaFold residue range is incomplete.')
  const modelSequence = residues.map((residue) => residue.aminoAcid).join('')
  assert(modelSequence === uniprot.sequence.value, 'AlphaFold model sequence does not match UniProt.')

  const confidenceRows = residues.map((residue) => ({
    position: residue.position,
    residue_name: residue.residueName,
    amino_acid: residue.aminoAcid,
    plddt: round(residue.plddt, 2),
    confidence_band: confidenceBand(residue.plddt)
  }))
  const byPosition = new Map(confidenceRows.map((row) => [row.position, row]))

  const domains = domainMap.domains.map((domain) => {
    const values = []
    for (let position = domain.start; position <= domain.end; position += 1) {
      const row = byPosition.get(position)
      assert(row, `AlphaFold is missing residue ${position} in ${domain.id}.`)
      values.push(row.plddt)
    }
    const coverage = domainMap.domainCoverage.find((row) => row.domain_id === domain.id)
    assert(coverage, `Missing experimental coverage for ${domain.id}.`)
    const veryHighFraction = values.filter((value) => value >= 90).length / values.length
    const confidentFraction = values.filter((value) => value >= 70).length / values.length
    return {
      domain_id: domain.id,
      domain_name: domain.name,
      start: domain.start,
      end: domain.end,
      length: domain.length,
      median_plddt: round(median(values), 2),
      mean_plddt: round(mean(values), 2),
      min_plddt: round(Math.min(...values), 2),
      max_plddt: round(Math.max(...values), 2),
      very_high_fraction: round(veryHighFraction, 4),
      confident_fraction: round(confidentFraction, 4),
      experimental_coverage_fraction: coverage.experimental_coverage_fraction,
      experimental_structures: coverage.experimental_structures,
      experimental_structure_count: coverage.experimental_structure_count
    }
  })

  const bandCounts = { 'very-high': 0, confident: 0, low: 0, 'very-low': 0 }
  for (const row of confidenceRows) bandCounts[row.confidence_band] += 1

  const summary = {
    schemaVersion: 1,
    caseId,
    generatedAt: new Date().toISOString(),
    model: {
      entityId: alphaFoldMetadata.modelEntityId,
      version: alphaFoldMetadata.latestVersion,
      createdDate: alphaFoldMetadata.modelCreatedDate,
      provider: alphaFoldMetadata.providerId,
      globalMetricValue: alphaFoldMetadata.globalMetricValue
    },
    residueCount: confidenceRows.length,
    sequenceMatchesUniProt: true,
    computedMeanPlddt: round(mean(confidenceRows.map((row) => row.plddt)), 2),
    bandCounts,
    domainCount: domains.length,
    domains
  }

  await writeText(
    join(projectRoot, 'results', 'structure', 'egfr-plddt-residues.csv'),
    toCsv(['position', 'residue_name', 'amino_acid', 'plddt', 'confidence_band'], confidenceRows)
  )
  await writeJson(join(projectRoot, 'results', 'structure', 'egfr-plddt-residues.json'), {
    schemaVersion: 1,
    caseId,
    residues: confidenceRows
  })
  await writeText(
    join(projectRoot, 'results', 'structure', 'egfr-domain-confidence.csv'),
    toCsv(
      [
        'domain_id',
        'domain_name',
        'start',
        'end',
        'length',
        'median_plddt',
        'mean_plddt',
        'min_plddt',
        'max_plddt',
        'very_high_fraction',
        'confident_fraction',
        'experimental_coverage_fraction',
        'experimental_structure_count',
        'experimental_structures'
      ],
      domains.map((domain) => ({ ...domain, experimental_structures: domain.experimental_structures.join(';') }))
    )
  )
  await writeJson(join(projectRoot, 'results', 'structure', 'egfr-domain-confidence.json'), summary)

  process.stdout.write(
    `${JSON.stringify({
      status: 'passed',
      caseId,
      residueCount: confidenceRows.length,
      meanPlddt: summary.computedMeanPlddt,
      domainCount: domains.length,
      bandCounts
    })}\n`
  )
}

main().catch((error) => {
  process.stderr.write(`${JSON.stringify({ status: 'failed', caseId, message: String(error?.message ?? error) })}\n`)
  process.exitCode = 1
})
