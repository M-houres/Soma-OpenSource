import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import process from 'node:process'

export const caseId = 'egfr-protein-evidence-001'
export const projectRoot = process.env.SOMA_CASE_PROJECT_ROOT ?? process.cwd()

export const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'))
export const readText = async (path) => readFile(path, 'utf8')

export const writeText = async (path, value) => {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, value, 'utf8')
}

export const writeJson = async (path, value) => {
  await writeText(path, `${JSON.stringify(value, null, 2)}\n`)
}

export const sha256 = (value) => createHash('sha256').update(value).digest('hex')

export const digestFile = async (relativePath) => {
  const buffer = await readFile(join(projectRoot, ...relativePath.split('/')))
  return { path: relativePath, bytes: buffer.byteLength, sha256: sha256(buffer) }
}

export const round = (value, digits = 4) => Number(value.toFixed(digits))

export const median = (values) => {
  if (values.length === 0) return null
  const sorted = [...values].sort((left, right) => left - right)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle]
}

export const mean = (values) =>
  values.length === 0 ? null : values.reduce((total, value) => total + value, 0) / values.length

export const percentile = (values, fraction) => {
  if (values.length === 0) return null
  const sorted = [...values].sort((left, right) => left - right)
  const index = (sorted.length - 1) * fraction
  const lower = Math.floor(index)
  const upper = Math.ceil(index)
  if (lower === upper) return sorted[lower]
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (index - lower)
}

export const readVariables = async (defaults) => {
  const path = process.env.SOMA_CASE_VARIABLES_FILE
  if (!path) return { ...defaults }
  const values = JSON.parse(await readFile(path, 'utf8'))
  return { ...defaults, ...values }
}

export const csvEscape = (value) => {
  const text = value === null || value === undefined ? '' : String(value)
  return /[",\r\n]/u.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

export const toCsv = (headers, rows) =>
  [headers.join(','), ...rows.map((row) => headers.map((header) => csvEscape(row[header])).join(','))].join('\n') + '\n'

export const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}

export const THREE_TO_ONE = {
  ALA: 'A', ARG: 'R', ASN: 'N', ASP: 'D', CYS: 'C', GLN: 'Q', GLU: 'E', GLY: 'G',
  HIS: 'H', ILE: 'I', LEU: 'L', LYS: 'K', MET: 'M', PHE: 'F', PRO: 'P', SER: 'S',
  THR: 'T', TRP: 'W', TYR: 'Y', VAL: 'V', MSE: 'M', SEC: 'U', PYL: 'O'
}

export const confidenceBand = (plddt) => {
  if (plddt >= 90) return 'very-high'
  if (plddt >= 70) return 'confident'
  if (plddt >= 50) return 'low'
  return 'very-low'
}

export const gradeDomain = (domain, plddtThreshold, minimumCoverage) => {
  const coveragePass = domain.experimental_coverage_fraction >= minimumCoverage
  const confidencePass = domain.median_plddt >= plddtThreshold
  const multiStructurePass = domain.experimental_structure_count >= 2
  if (coveragePass && confidencePass && multiStructurePass) return 'A'
  if (coveragePass && confidencePass) return 'B'
  if (domain.experimental_coverage_fraction > 0 || domain.median_plddt >= 50) return 'C'
  return 'D'
}
