#!/usr/bin/env node
import { join } from 'node:path'
import process from 'node:process'

import {
  assert,
  caseId,
  projectRoot,
  readJson,
  readText,
  round,
  THREE_TO_ONE,
  toCsv,
  writeJson,
  writeText
} from './shared.mjs'

const accession = 'P00533'
const selectedPdbIds = ['1IVO', '1M14', '3GOP']
const domainSpecs = [
  {
    id: 'signal-peptide',
    name: '信号肽',
    featureType: 'Signal',
    description: null,
    provenance: 'UniProt Signal'
  },
  {
    id: 'extracellular',
    name: '胞外域',
    featureType: 'Topological domain',
    description: 'Extracellular',
    provenance: 'UniProt Topological domain'
  },
  {
    id: 'transmembrane',
    name: '跨膜螺旋',
    featureType: 'Transmembrane',
    description: 'Helical',
    provenance: 'UniProt Transmembrane'
  },
  {
    id: 'juxtamembrane',
    name: '近膜/激活区',
    featureType: 'Region',
    description: 'Important for dimerization, phosphorylation and activation',
    provenance: 'UniProt Region'
  },
  {
    id: 'kinase',
    name: '蛋白激酶域',
    featureType: 'Domain',
    description: 'Protein kinase',
    provenance: 'UniProt Domain'
  },
  {
    id: 'disordered-ctd',
    name: 'C 端无序区',
    featureType: 'Region',
    description: 'Disordered',
    provenance: 'UniProt Region'
  }
]

const property = (crossReference, key) =>
  crossReference.properties?.find((item) => item.key === key)?.value ?? null

const featureFor = (features, spec) => {
  const matches = features.filter(
    (feature) =>
      feature.type === spec.featureType &&
      (spec.description === null || (feature.description ?? '') === spec.description)
  )
  assert(matches.length === 1, `Expected one UniProt feature for ${spec.id}, found ${matches.length}.`)
  return matches[0]
}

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
  assert(mappings.length > 0, `No DBREF mapping for ${pdbId}/${accession}.`)
  return mappings
}

const parsePdbCoverage = (text, pdbId, uniprotSequence) => {
  const mappings = parseDbref(text, pdbId)
  const mappingByChain = new Map(mappings.map((mapping) => [mapping.chain, mapping]))
  const observed = new Set()
  const mismatches = []
  const seen = new Set()

  for (const line of text.split(/\r?\n/u)) {
    if (!line.startsWith('ATOM  ')) continue
    if (line.slice(12, 16).trim() !== 'CA') continue
    const chain = line.slice(21, 22)
    const mapping = mappingByChain.get(chain)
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
    const residueName = line.slice(17, 20).trim()
    const aminoAcid = THREE_TO_ONE[residueName]
    if (!aminoAcid) {
      mismatches.push({ chain, residueNumber, position, reason: 'unsupported-residue-name', residueName })
      continue
    }
    if (aminoAcid !== uniprotSequence[position - 1]) {
      mismatches.push({
        chain,
        residueNumber,
        position,
        reason: 'sequence-mismatch',
        expected: uniprotSequence[position - 1],
        observed: aminoAcid
      })
      continue
    }
    observed.add(position)
  }

  const chainRows = mappings.map((mapping) => {
    const chainResidues = [...observed].filter((position) => {
      return position >= mapping.uniprotStart && position <= mapping.uniprotEnd
    })
    return {
      pdb_id: pdbId,
      chain: mapping.chain,
      pdb_start: mapping.pdbStart,
      pdb_end: mapping.pdbEnd,
      uniprot_start: mapping.uniprotStart,
      uniprot_end: mapping.uniprotEnd,
      observed_ca_residues: chainResidues.length,
      observed_fraction: round(chainResidues.length / (mapping.uniprotEnd - mapping.uniprotStart + 1), 4),
      sequence_mismatch_count: mismatches.filter((mismatch) => mismatch.chain === mapping.chain).length
    }
  })

  return {
    observedResidues: [...observed].sort((left, right) => left - right),
    mismatches,
    chainRows,
    mappings
  }
}

const main = async () => {
  const uniprot = await readJson(join(projectRoot, 'data', 'cache', 'P00533.json'))
  assert(uniprot.primaryAccession === accession, 'Unexpected UniProt accession.')
  assert(uniprot.sequence?.length === 1210, 'Unexpected EGFR sequence length.')
  const uniprotSequence = uniprot.sequence.value

  const domains = domainSpecs.map((spec) => {
    const feature = featureFor(uniprot.features, spec)
    return {
      id: spec.id,
      name: spec.name,
      feature_type: spec.featureType,
      description: feature.description ?? null,
      provenance: spec.provenance,
      start: feature.location.start.value,
      end: feature.location.end.value,
      length: feature.location.end.value - feature.location.start.value + 1
    }
  })

  const pdbCrossReferences = uniprot.uniProtKBCrossReferences.filter(
    (crossReference) => crossReference.database === 'PDB' && selectedPdbIds.includes(crossReference.id)
  )
  assert(pdbCrossReferences.length === selectedPdbIds.length, 'A selected PDB entry is absent from UniProt.')

  const structures = []
  const chainRows = []
  const experimentalResidues = new Set()
  for (const pdbId of selectedPdbIds) {
    const crossReference = pdbCrossReferences.find((candidate) => candidate.id === pdbId)
    assert(crossReference, `Missing UniProt cross-reference for ${pdbId}.`)
    const text = await readText(join(projectRoot, 'data', 'cache', `${pdbId}.pdb`))
    const coverage = parsePdbCoverage(text, pdbId, uniprotSequence)
    for (const position of coverage.observedResidues) experimentalResidues.add(position)
    for (const row of coverage.chainRows) {
      chainRows.push({
        ...row,
        method: property(crossReference, 'Method'),
        resolution: property(crossReference, 'Resolution'),
        uniprot_crossref_chains: property(crossReference, 'Chains')
      })
    }
    structures.push({
      id: pdbId,
      method: property(crossReference, 'Method'),
      resolution: property(crossReference, 'Resolution'),
      uniprot_crossref_chains: property(crossReference, 'Chains'),
      chainRanges: coverage.mappings,
      observedResidueCount: coverage.observedResidues.length,
      observedResidues: coverage.observedResidues,
      sequenceMismatches: coverage.mismatches
    })
  }

  const experimental = [...experimentalResidues].sort((left, right) => left - right)
  const domainCoverage = domains.map((domain) => {
    const covered = experimental.filter((position) => position >= domain.start && position <= domain.end)
    const coveringStructures = structures
      .filter((structure) => structure.observedResidues.some((position) => position >= domain.start && position <= domain.end))
      .map((structure) => structure.id)
    return {
      domain_id: domain.id,
      domain_name: domain.name,
      start: domain.start,
      end: domain.end,
      length: domain.length,
      experimental_residue_count: covered.length,
      experimental_coverage_fraction: round(covered.length / domain.length, 4),
      experimental_structures: coveringStructures,
      experimental_structure_count: coveringStructures.length,
      experimental_residues: covered
    }
  })

  const functionalSites = uniprot.features
    .filter((feature) => ['Active site', 'Binding site', 'Site'].includes(feature.type))
    .map((feature) => {
      const start = feature.location.start.value
      const end = feature.location.end.value
      return {
        type: feature.type,
        description: feature.description ?? null,
        ligand: feature.ligand?.name ?? null,
        start,
        end,
        feature_id: feature.featureId ?? null,
        overlapping_regions: domains
          .filter((domain) => start <= domain.end && end >= domain.start)
          .map((domain) => domain.id)
      }
    })

  const naturalVariantCount = uniprot.features.filter((feature) => feature.type === 'Natural variant').length
  const output = {
    schemaVersion: 1,
    caseId,
    generatedAt: new Date().toISOString(),
    accession,
    proteinName: uniprot.proteinDescription?.recommendedName?.fullName?.value ?? null,
    sequenceLength: uniprotSequence.length,
    domainCount: domains.length,
    domains,
    domainCoverage,
    experimentalStructureCount: structures.length,
    experimentalStructures: structures,
    experimentalResidues: experimental,
    functionalSites,
    naturalVariantCount,
    mappingMethod: 'PDB DBREF maps construct residue numbers to UniProt positions; CA residues are accepted only when the three-letter code matches the UniProt sequence.'
  }

  await writeJson(join(projectRoot, 'results', 'annotation', 'egfr-domain-map.json'), output)
  await writeText(
    join(projectRoot, 'results', 'annotation', 'egfr-domain-structure-map.csv'),
    toCsv(
      [
        'domain_id',
        'domain_name',
        'provenance',
        'start',
        'end',
        'length',
        'experimental_residue_count',
        'experimental_coverage_fraction',
        'experimental_structure_count',
        'experimental_structures'
      ],
      domainCoverage.map((row) => ({
        ...row,
        provenance: domains.find((domain) => domain.id === row.domain_id).provenance,
        experimental_structures: row.experimental_structures.join(';')
      }))
    )
  )
  await writeText(
    join(projectRoot, 'results', 'annotation', 'egfr-pdb-coverage.csv'),
    toCsv(
      [
        'pdb_id',
        'method',
        'resolution',
        'uniprot_crossref_chains',
        'chain',
        'pdb_start',
        'pdb_end',
        'uniprot_start',
        'uniprot_end',
        'observed_ca_residues',
        'observed_fraction',
        'sequence_mismatch_count'
      ],
      chainRows
    )
  )

  process.stdout.write(
    `${JSON.stringify({
      status: 'passed',
      caseId,
      sequenceLength: output.sequenceLength,
      domainCount: output.domainCount,
      experimentalStructureCount: output.experimentalStructureCount,
      experimentalResidueCounts: Object.fromEntries(structures.map((structure) => [structure.id, structure.observedResidueCount])),
      naturalVariantCount
    })}\n`
  )
}

main().catch((error) => {
  process.stderr.write(`${JSON.stringify({ status: 'failed', caseId, message: String(error?.message ?? error) })}\n`)
  process.exitCode = 1
})
