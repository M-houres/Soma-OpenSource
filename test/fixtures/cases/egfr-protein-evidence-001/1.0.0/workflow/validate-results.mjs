#!/usr/bin/env node
import { join } from 'node:path'
import process from 'node:process'

import {
  assert,
  caseId,
  digestFile,
  gradeDomain,
  median,
  projectRoot,
  readJson,
  readText,
  readVariables,
  round,
  sha256,
  THREE_TO_ONE,
  writeJson
} from './shared.mjs'

const accession = 'P00533'
const selectedPdbIds = ['1IVO', '1M14', '3GOP']
const expectedDomainSpecs = [
  ['signal-peptide', 'Signal', null, 1, 24],
  ['extracellular', 'Topological domain', 'Extracellular', 25, 645],
  ['transmembrane', 'Transmembrane', 'Helical', 646, 668],
  [
    'juxtamembrane',
    'Region',
    'Important for dimerization, phosphorylation and activation',
    688,
    704
  ],
  ['kinase', 'Domain', 'Protein kinase', 712, 979],
  ['disordered-ctd', 'Region', 'Disordered', 1097, 1137]
]

const parseDbref = (text, pdbId) => {
  const mappings = []
  for (const line of text.split(/\r?\n/u)) {
    if (!line.startsWith('DBREF  ')) continue
    const tokens = line.trim().split(/\s+/u)
    if (tokens.length < 10) continue
    if (tokens[1] !== pdbId || tokens[5] !== 'UNP' || tokens[6] !== accession) continue
    mappings.push({
      chain: tokens[2],
      pdbStart: Number(tokens[3]),
      pdbEnd: Number(tokens[4]),
      uniprotStart: Number(tokens[8]),
      uniprotEnd: Number(tokens[9])
    })
  }
  return mappings
}

const recomputePdbCoverage = (text, pdbId, sequence) => {
  const mappings = parseDbref(text, pdbId)
  const byChain = new Map(mappings.map((mapping) => [mapping.chain, mapping]))
  const observed = new Set()
  const mismatches = []
  const seen = new Set()
  for (const line of text.split(/\r?\n/u)) {
    if (!line.startsWith('ATOM  ')) continue
    if (line.slice(12, 16).trim() !== 'CA') continue
    const chain = line.slice(21, 22)
    const mapping = byChain.get(chain)
    if (!mapping) continue
    const residueNumber = Number.parseInt(line.slice(22, 26), 10)
    const insertionCode = line.slice(26, 27)
    if (!Number.isFinite(residueNumber)) continue
    if (residueNumber < mapping.pdbStart || residueNumber > mapping.pdbEnd) continue
    const key = `${chain}:${residueNumber}:${insertionCode}`
    if (seen.has(key)) continue
    seen.add(key)
    const position = mapping.uniprotStart + (residueNumber - mapping.pdbStart)
    if (position < mapping.uniprotStart || position > mapping.uniprotEnd) continue
    const aminoAcid = THREE_TO_ONE[line.slice(17, 20).trim()]
    if (!aminoAcid || aminoAcid !== sequence[position - 1]) {
      mismatches.push({ chain, residueNumber, position })
      continue
    }
    observed.add(position)
  }
  return {
    mappings,
    observedResidues: [...observed].sort((left, right) => left - right),
    mismatches
  }
}

const parseAlphaFold = (text) => {
  const residues = new Map()
  for (const line of text.split(/\r?\n/u)) {
    if (!line.startsWith('ATOM  ')) continue
    if (line.slice(12, 16).trim() !== 'CA') continue
    const position = Number.parseInt(line.slice(22, 26), 10)
    const aminoAcid = THREE_TO_ONE[line.slice(17, 20).trim()]
    const plddt = Number.parseFloat(line.slice(60, 66).trim())
    if (!Number.isFinite(position) || !aminoAcid || !Number.isFinite(plddt)) continue
    if (!residues.has(position)) residues.set(position, { position, aminoAcid, plddt })
  }
  return [...residues.values()].sort((left, right) => left.position - right.position)
}

const parseCsvRows = (text) => {
  const lines = text.trim().split(/\r?\n/u)
  const headers = lines[0].split(',')
  return lines.slice(1).map((line) => {
    const values = line.split(',')
    return Object.fromEntries(headers.map((header, index) => [header, values[index] ?? '']))
  })
}

const main = async () => {
  const variables = await readVariables({
    'plddt-threshold': 70,
    'min-resolved-fraction': 0.5
  })
  const plddtThreshold = Number(variables['plddt-threshold'])
  const minimumCoverage = Number(variables['min-resolved-fraction'])
  assert(
    Number.isFinite(plddtThreshold) && plddtThreshold >= 40 && plddtThreshold <= 95,
    'pLDDT threshold is out of range.'
  )
  assert(
    Number.isFinite(minimumCoverage) && minimumCoverage >= 0.1 && minimumCoverage <= 1,
    'Coverage threshold is out of range.'
  )

  const lock = await readJson(join(projectRoot, 'data', 'source-lock.json'))
  assert(
    lock.caseId === caseId && lock.datasets.length === 6,
    'Source lock is not the six-source EGFR lock.'
  )
  const sourceChecks = []
  for (const dataset of lock.datasets) {
    const buffer = await readText(join(projectRoot, ...dataset.path.split('/')))
    assert(Buffer.byteLength(buffer, 'utf8') === dataset.sizeBytes, `${dataset.id} size changed.`)
    assert(sha256(buffer) === dataset.sha256, `${dataset.id} SHA-256 changed.`)
    sourceChecks.push({
      id: dataset.id,
      bytes: Buffer.byteLength(buffer, 'utf8'),
      sha256: dataset.sha256,
      status: 'passed'
    })
  }

  const uniprot = await readJson(join(projectRoot, 'data', 'cache', 'P00533.json'))
  assert(
    uniprot.primaryAccession === accession && uniprot.sequence.length === 1210,
    'UniProt sequence invariant failed.'
  )
  const sequence = uniprot.sequence.value
  const domainMap = await readJson(
    join(projectRoot, 'results', 'annotation', 'egfr-domain-map.json')
  )
  assert(
    domainMap.caseId === caseId && domainMap.sequenceLength === 1210,
    'Domain map sequence length is wrong.'
  )
  assert(
    domainMap.domainCount === 6 && domainMap.domains.length === 6,
    'Domain map must contain six regions.'
  )
  for (const [id, type, description, start, end] of expectedDomainSpecs) {
    const domain = domainMap.domains.find((candidate) => candidate.id === id)
    assert(domain, `Missing domain ${id}.`)
    assert(domain.start === start && domain.end === end, `Domain bounds changed for ${id}.`)
    const feature = uniprot.features.find(
      (candidate) =>
        candidate.type === type &&
        (description === null || (candidate.description ?? '') === description) &&
        candidate.location.start.value === start &&
        candidate.location.end.value === end
    )
    assert(feature, `UniProt feature missing for ${id}.`)
  }

  const pdbCrossReferences = uniprot.uniProtKBCrossReferences.filter(
    (crossReference) =>
      crossReference.database === 'PDB' && selectedPdbIds.includes(crossReference.id)
  )
  assert(pdbCrossReferences.length === 3, 'UniProt does not cross-reference all three PDB entries.')
  const observedUnion = new Set()
  const experimentalCounts = {}
  const experimentalMismatchCounts = {}
  for (const pdbId of selectedPdbIds) {
    const text = await readText(join(projectRoot, 'data', 'cache', `${pdbId}.pdb`))
    const recomputed = recomputePdbCoverage(text, pdbId, sequence)
    const recorded = domainMap.experimentalStructures.find((structure) => structure.id === pdbId)
    assert(recorded, `Domain map missing structure ${pdbId}.`)
    assert(
      recorded.observedResidueCount === recomputed.observedResidues.length,
      `Coverage count changed for ${pdbId}.`
    )
    assert(
      JSON.stringify(recorded.observedResidues) === JSON.stringify(recomputed.observedResidues),
      `Coverage positions changed for ${pdbId}.`
    )
    assert(
      recorded.chainRanges.length === recomputed.mappings.length,
      `DBREF chain count changed for ${pdbId}.`
    )
    for (const residue of recomputed.observedResidues) observedUnion.add(residue)
    experimentalCounts[pdbId] = recomputed.observedResidues.length
    experimentalMismatchCounts[pdbId] = recomputed.mismatches.length
  }
  assert(
    JSON.stringify(domainMap.experimentalResidues) ===
      JSON.stringify([...observedUnion].sort((left, right) => left - right)),
    'Experimental residue union is inconsistent.'
  )
  for (const coverage of domainMap.domainCoverage) {
    const covered = domainMap.experimentalResidues.filter(
      (position) => position >= coverage.start && position <= coverage.end
    ).length
    assert(
      covered === coverage.experimental_residue_count,
      `Coverage count mismatch for ${coverage.domain_id}.`
    )
    assert(
      round(covered / coverage.length, 4) === coverage.experimental_coverage_fraction,
      `Coverage fraction mismatch for ${coverage.domain_id}.`
    )
  }

  const alphaFoldMetadata = (
    await readJson(join(projectRoot, 'data', 'cache', 'alphafold-P00533.json'))
  )[0]
  assert(
    alphaFoldMetadata.modelEntityId === 'AF-P00533-F1' && alphaFoldMetadata.latestVersion === 6,
    'Unexpected AlphaFold model.'
  )
  assert(
    alphaFoldMetadata.uniprotSequence === sequence,
    'AlphaFold sequence does not match UniProt.'
  )
  const modelResidues = parseAlphaFold(
    await readText(join(projectRoot, 'data', 'cache', 'AF-P00533-F1-model_v6.pdb'))
  )
  assert(modelResidues.length === 1210, 'AlphaFold residue count is not 1,210.')
  assert(
    modelResidues.map((residue) => residue.aminoAcid).join('') === sequence,
    'AlphaFold model sequence mismatch.'
  )
  const plddtRows = await readJson(
    join(projectRoot, 'results', 'structure', 'egfr-plddt-residues.json')
  )
  assert(plddtRows.residues.length === 1210, 'pLDDT result table is incomplete.')
  for (let index = 0; index < modelResidues.length; index += 1) {
    const expected = modelResidues[index]
    const recorded = plddtRows.residues[index]
    assert(
      recorded.position === expected.position && recorded.plddt === round(expected.plddt, 2),
      `pLDDT mismatch at residue ${expected.position}.`
    )
  }
  const confidence = await readJson(
    join(projectRoot, 'results', 'structure', 'egfr-domain-confidence.json')
  )
  assert(
    confidence.residueCount === 1210 && confidence.sequenceMatchesUniProt === true,
    'AlphaFold confidence summary is invalid.'
  )
  for (const domain of domainMap.domains) {
    const values = modelResidues
      .filter((residue) => residue.position >= domain.start && residue.position <= domain.end)
      .map((residue) => round(residue.plddt, 2))
    const recorded = confidence.domains.find((candidate) => candidate.domain_id === domain.id)
    assert(recorded, `Missing confidence summary for ${domain.id}.`)
    assert(
      recorded.median_plddt === round(median(values), 2),
      `Median pLDDT mismatch for ${domain.id}.`
    )
    assert(
      recorded.min_plddt === round(Math.min(...values), 2),
      `Minimum pLDDT mismatch for ${domain.id}.`
    )
    assert(
      recorded.max_plddt === round(Math.max(...values), 2),
      `Maximum pLDDT mismatch for ${domain.id}.`
    )
  }

  const naturalVariants = uniprot.features.filter((feature) => feature.type === 'Natural variant')
  assert(naturalVariants.length === 40, 'UniProt Natural variant count changed.')
  const variantMap = await readJson(
    join(projectRoot, 'results', 'variants', 'egfr-variant-context.json')
  )
  assert(variantMap.variants.length === 40, 'Variant result table must contain 40 rows.')
  const plddtByPosition = new Map(plddtRows.residues.map((row) => [row.position, row.plddt]))
  for (const feature of naturalVariants) {
    const recorded = variantMap.variants.find((variant) => variant.feature_id === feature.featureId)
    assert(recorded, `Missing variant ${feature.featureId}.`)
    const position = feature.location.start.value
    assert(recorded.position === position, `Variant position mismatch for ${feature.featureId}.`)
    assert(
      recorded.plddt === plddtByPosition.get(position),
      `Variant pLDDT mismatch for ${feature.featureId}.`
    )
    assert(
      recorded.experimentally_observed === observedUnion.has(position),
      `Variant coverage flag mismatch for ${feature.featureId}.`
    )
  }

  const grades = await readJson(join(projectRoot, 'results', 'evidence', 'egfr-domain-grades.json'))
  assert(
    grades.domains.length === 6 && grades.status === 'passed',
    'Evidence grade table is incomplete.'
  )
  assert(grades.variables['plddt-threshold'] === plddtThreshold, 'pLDDT variable was not applied.')
  assert(
    grades.variables['min-resolved-fraction'] === minimumCoverage,
    'Coverage variable was not applied.'
  )
  for (const domain of confidence.domains) {
    const recorded = grades.domains.find((candidate) => candidate.domain_id === domain.domain_id)
    assert(recorded, `Missing grade for ${domain.domain_id}.`)
    assert(
      recorded.grade === gradeDomain(domain, plddtThreshold, minimumCoverage),
      `Grade mismatch for ${domain.domain_id}.`
    )
  }
  const gradeCsv = parseCsvRows(
    await readText(join(projectRoot, 'results', 'evidence', 'egfr-domain-grades.csv'))
  )
  assert(gradeCsv.length === 6, 'Domain grade CSV must have six rows.')
  const tierCsv = parseCsvRows(
    await readText(join(projectRoot, 'results', 'evidence', 'egfr-variant-tiers.csv'))
  )
  assert(tierCsv.length === 40, 'Variant tier CSV must have 40 rows.')
  assert(
    tierCsv.every((row) => row.structural_context_tier),
    'A variant row lacks a structural context tier.'
  )

  const sensitivity = await readJson(
    join(projectRoot, 'results', 'validation', 'egfr-sensitivity-summary.json')
  )
  assert(
    sensitivity.scenarioCount === 9 && sensitivity.status === 'passed',
    'Sensitivity summary must contain nine scenarios.'
  )
  assert(
    sensitivity.baseline.plddt_threshold === plddtThreshold,
    'Sensitivity baseline pLDDT threshold is wrong.'
  )
  assert(
    sensitivity.baseline.minimum_coverage === minimumCoverage,
    'Sensitivity baseline coverage threshold is wrong.'
  )
  const sensitivityCsv = parseCsvRows(
    await readText(join(projectRoot, 'results', 'validation', 'egfr-sensitivity.csv'))
  )
  assert(sensitivityCsv.length === 9, 'Sensitivity CSV must contain nine rows.')
  for (const row of sensitivityCsv) {
    const plddtThresholdValue = Number(row.plddt_threshold)
    const coverageValue = Number(row.minimum_coverage)
    const expected = confidence.domains.map((domain) =>
      gradeDomain(domain, plddtThresholdValue, coverageValue)
    )
    const expectedCounts = { A: 0, B: 0, C: 0, D: 0 }
    for (const grade of expected) expectedCounts[grade] += 1
    assert(Number(row.grade_a_count) === expectedCounts.A, 'Sensitivity A count mismatch.')
    assert(Number(row.grade_b_count) === expectedCounts.B, 'Sensitivity B count mismatch.')
    assert(Number(row.grade_c_count) === expectedCounts.C, 'Sensitivity C count mismatch.')
    assert(Number(row.grade_d_count) === expectedCounts.D, 'Sensitivity D count mismatch.')
  }
  const alwaysA = confidence.domains
    .map((domain) => domain.domain_id)
    .filter((domainId) =>
      sensitivityCsv.every((row) => {
        const domain = confidence.domains.find((candidate) => candidate.domain_id === domainId)
        return (
          gradeDomain(domain, Number(row.plddt_threshold), Number(row.minimum_coverage)) === 'A'
        )
      })
    )
  assert(
    JSON.stringify(alwaysA) === JSON.stringify(sensitivity.alwaysGradeAAcrossScenarios),
    'Stable A-region list is inconsistent.'
  )

  const report = await readText(join(projectRoot, 'results', 'summary.md'))
  const figure = await readText(
    join(projectRoot, 'results', 'figures', 'egfr-domain-evidence-map.svg')
  )
  assert(
    report.includes('数据库事实') && report.includes('计算预测') && report.includes('临床解释'),
    'Report lacks the required evidence-boundary sections.'
  )
  assert(
    report.includes('1,210') && report.includes('40') && report.includes('9'),
    'Report omits key result counts.'
  )
  assert(
    figure.startsWith('<svg') && figure.includes('EGFR') && figure.includes('胞外域'),
    'SVG evidence figure is missing or invalid.'
  )

  const manifest = await readJson(join(projectRoot, 'results', 'manifest.json'))
  const expectedResultPaths = [
    'results/annotation/egfr-domain-map.json',
    'results/annotation/egfr-domain-structure-map.csv',
    'results/annotation/egfr-pdb-coverage.csv',
    'results/structure/egfr-plddt-residues.csv',
    'results/structure/egfr-plddt-residues.json',
    'results/structure/egfr-domain-confidence.csv',
    'results/structure/egfr-domain-confidence.json',
    'results/variants/egfr-variant-context.csv',
    'results/variants/egfr-variant-context.json',
    'results/variants/egfr-variant-summary.json',
    'results/evidence/egfr-domain-grades.csv',
    'results/evidence/egfr-domain-grades.json',
    'results/evidence/egfr-variant-tiers.csv',
    'results/validation/egfr-sensitivity.csv',
    'results/validation/egfr-sensitivity-summary.json',
    'results/summary.md',
    'results/figures/egfr-domain-evidence-map.svg'
  ]
  assert(
    Array.isArray(manifest.files) && manifest.files.length === expectedResultPaths.length,
    'Result manifest file count is wrong.'
  )
  assert(
    JSON.stringify(manifest.files.map((file) => file.path).sort()) ===
      JSON.stringify([...expectedResultPaths].sort()),
    'Result manifest contains an unexpected file set.'
  )
  for (const file of manifest.files) {
    const digest = await digestFile(file.path)
    assert(
      digest.bytes === file.bytes && digest.sha256 === file.sha256,
      `Result hash mismatch: ${file.path}`
    )
  }

  const validation = {
    schemaVersion: 1,
    caseId,
    status: 'passed',
    checkedAt: new Date().toISOString(),
    runId: process.env.SOMA_CASE_RUN_ID ?? null,
    variables: {
      'plddt-threshold': plddtThreshold,
      'min-resolved-fraction': minimumCoverage
    },
    checks: {
      sourceSnapshots: sourceChecks,
      sequenceLength: sequence.length,
      domains: domainMap.domainCount,
      experimentalStructures: selectedPdbIds.length,
      experimentalResidueCounts: experimentalCounts,
      experimentalSequenceMismatchCounts: experimentalMismatchCounts,
      naturalVariants: naturalVariants.length,
      plddtResidues: modelResidues.length,
      variantMapRows: variantMap.variants.length,
      domainGradeRows: grades.domains.length,
      variantTierRows: tierCsv.length,
      sensitivityScenarios: sensitivityCsv.length,
      reportAndFigurePresent: true,
      resultManifestHashesVerified: true
    },
    scientificBoundary:
      'This is an automated consistency and provenance check. It is not biological validation, clinical validation or regulatory validation, and it does not support pathogenic, diagnostic, prognostic, treatment or target-priority conclusions.',
    limitations: [
      'Only three selected PDB entries are analyzed; this is not an exhaustive structural census.',
      'Experimental coverage means observed CA residues in the selected constructs, not functional validation.',
      'AlphaFold pLDDT is a prediction confidence metric, not an experimental accuracy estimate.',
      'UniProt Natural variant descriptions are retained as source annotations and are not reclassified.'
    ]
  }
  await writeJson(join(projectRoot, 'results', 'validation.json'), validation)
  process.stdout.write(
    `${JSON.stringify({
      status: 'passed',
      caseId,
      validation: 'results/validation.json',
      sourceCount: sourceChecks.length,
      domainCount: domainMap.domainCount,
      variantCount: naturalVariants.length,
      sensitivityScenarios: sensitivityCsv.length
    })}\n`
  )
}

main().catch((error) => {
  process.stderr.write(
    `${JSON.stringify({ status: 'failed', caseId, message: String(error?.message ?? error) })}\n`
  )
  process.exitCode = 1
})
