import type { CreateArtifactVersionRequest } from '../../shared/artifact-provenance'
import type { NotebookRunRecord } from '../../shared/notebook'

export const NOTEBOOK_REPORT_VERIFICATION_MAX_BYTES = 4 * 1024 * 1024

type ReportNumericClaim = {
  raw: string
  line: number
  kind: 'number' | 'integer' | 'fraction'
  label?: 'n' | 'df' | 'p'
  absolute?: boolean
  value?: number
  tolerance?: number
  fraction?: string
}

type ReportNumericVerification = {
  checked: number
  mismatches: ReportNumericClaim[]
}

const RESULT_CUES =
  /(?:\bp\s*(?:值|value)?\s*[=<>≤≥]|\bCI\b|置信区间|\b(?:mean|median|sd|se|df|n)\b|均值|中位数|标准差|标准误|统计|检验|结果|效应量|显著|下降|降低|减少|上升|增加|升高|decrease[ds]?|reduction|increase[ds]?|changed?)/iu
const NUMBER_PATTERN =
  /(?<![\w.])[+−-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:[eE][+-]?\d+)?(?:\s*[×xX]\s*10\s*(?:\^\s*)?(?:[⁺⁻]?[⁰¹²³⁴⁵⁶⁷⁸⁹]+|[+−-]?\d+))?/gu
const SUPERSCRIPT_DIGITS: Readonly<Record<string, string>> = {
  '⁰': '0',
  '¹': '1',
  '²': '2',
  '³': '3',
  '⁴': '4',
  '⁵': '5',
  '⁶': '6',
  '⁷': '7',
  '⁸': '8',
  '⁹': '9',
  '⁺': '+',
  '⁻': '-'
}

const normalizeLine = (line: string): string =>
  line
    .replace(/https?:\/\/\S+/gu, ' ')
    .replace(/`[^`\n]+`/gu, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/gu, ' ')
    .replace(/\[[^\]]*\]\([^)]*\)/gu, ' ')
    .replace(/<[^>]+>/gu, ' ')
    .replace(/^\s{0,3}#{1,6}\s*(?:\d+(?:\.\d+)*[.)]?\s+)?/u, '')
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+/u, '')
    .replace(/^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/u, ' ')
    .replace(/\b[vV]\d+(?:\.\d+)+/gu, ' ')
    .replace(/(?:α|alpha|显著性水平)\s*[=:：]\s*\d+(?:\.\d+)?/giu, ' ')
    .replace(
      /\b(?:Python|Node(?:\.js)?|R|SciPy|pandas|NumPy|Matplotlib|SPSS|Stata|Prism)\s+\d+(?:\.\d+)+/giu,
      ' '
    )

const reportLines = (text: string): Array<{ line: number; text: string }> => {
  const lines: Array<{ line: number; text: string }> = []
  let inFence = false
  text.split(/\r?\n/u).forEach((line, index) => {
    const trimmed = line.trimStart()
    if (/^[-*+]\s+\[[ xX]\]\s/u.test(trimmed)) return
    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      inFence = !inFence
      return
    }
    if (!inFence) lines.push({ line: index + 1, text: normalizeLine(line) })
  })
  return lines
}

const normalizeNumber = (raw: string): string =>
  raw
    .replace(/\s+/gu, '')
    .replace(/−/gu, '-')
    .replace(/,/gu, '')
    .replace(/[×xX]10(?:\^)?([⁺⁻]?[⁰¹²³⁴⁵⁶⁷⁸⁹]+)/gu, (_match, exponent: string) => {
      const normalizedExponent = Array.from(exponent)
        .map((character) => SUPERSCRIPT_DIGITS[character] ?? character)
        .join('')
      return `e${normalizedExponent}`
    })
    .replace(/[×xX]10\^?([+-]?\d+)/gu, 'e$1')

const fractionDigits = (value: string): number => {
  const mantissa = value.split(/[eE]/u)[0] ?? value
  const decimal = mantissa.indexOf('.')
  return decimal >= 0 ? mantissa.length - decimal - 1 : 0
}

const numericDetails = (raw: string): { value: number; tolerance: number } | undefined => {
  const normalized = normalizeNumber(raw)
  const value = Number(normalized)
  if (!Number.isFinite(value)) return undefined
  const [mantissa, exponentText] = normalized.toLowerCase().split('e')
  const exponent = exponentText === undefined ? 0 : Number(exponentText)
  if (!Number.isFinite(exponent)) return undefined
  const decimals = fractionDigits(mantissa ?? normalized)
  const stepMagnitude = exponent - decimals
  return {
    value,
    tolerance: 0.5 * 10 ** stepMagnitude
  }
}

const isThresholdValue = (line: string, index: number): boolean =>
  /(?:[<>≤≥]|小于|大于|低于|高于|阈值|临界|threshold)\s*[*_]*$/iu.test(
    line.slice(Math.max(0, index - 24), index)
  )

const isConfidenceIntervalValue = (line: string, index: number): boolean =>
  /(?:\bCI\b|置信区间|confidence\s+interval)[^。\n]{0,60}$/iu.test(line.slice(0, index))

const isDirectionalMagnitude = (line: string, index: number): boolean =>
  /(?:下降|降低|减少|上升|增加|升高|相差|差异|变化|\b(?:decrease[ds]?|reduction|reduced|drop(?:ped)?|increase[ds]?|rise|changed?|difference)\b)\s*(?:约|为|了|of|by|to)?\s*[*_]*\s*$/iu.test(
    line.slice(Math.max(0, index - 24), index)
  )

const parseClaim = (
  raw: string,
  line: number,
  kind: ReportNumericClaim['kind'],
  options: Pick<ReportNumericClaim, 'label' | 'absolute'> = {}
): ReportNumericClaim | undefined => {
  if (kind === 'fraction') {
    return { raw, line, kind, fraction: normalizeNumber(raw) }
  }
  const details = numericDetails(raw)
  return details ? { raw, line, kind, ...options, ...details } : undefined
}

const reportNumericClaims = (text: string): ReportNumericClaim[] => {
  if (!RESULT_CUES.test(text)) return []
  const claims: ReportNumericClaim[] = []
  for (const { line, text: content } of reportLines(text)) {
    if (!RESULT_CUES.test(content)) continue
    for (const match of content.matchAll(NUMBER_PATTERN)) {
      const raw = match[0]
      const index = match.index ?? 0
      if (!/\d/u.test(raw) || isThresholdValue(content, index)) continue
      if (!/[.eE]/u.test(raw) && !/[×xX]\s*10/u.test(raw)) continue
      const claim = parseClaim(raw, line, 'number', {
        absolute:
          isConfidenceIntervalValue(content, index) || isDirectionalMagnitude(content, index)
      })
      if (claim) claims.push(claim)
    }

    for (const match of content.matchAll(/\b(n|N|df)\s*=\s*(\d+)(?![\d.])/gu)) {
      const label = match[1]!.toLowerCase() === 'n' ? 'n' : 'df'
      const claim = parseClaim(match[2]!, line, 'integer', { label })
      if (claim) claims.push(claim)
    }
    for (const match of content.matchAll(/\bp\s*(?:值|value)?\s*=\s*(\d+)(?![\d.])/giu)) {
      const claim = parseClaim(match[1]!, line, 'integer', { label: 'p' })
      if (claim) claims.push(claim)
    }
    for (const match of content.matchAll(/(?<![\w.])(\d+)\s*\/\s*(\d+)(?![\d.⁰¹²³⁴⁵⁶⁷⁸⁹])/gu)) {
      const claim = parseClaim(match[0], line, 'fraction')
      if (claim) claims.push(claim)
    }
  }
  const seen = new Set<string>()
  return claims.filter((claim) => {
    const key = `${claim.line}\0${claim.raw}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

const evidenceNumbers = (
  evidence: readonly string[]
): {
  numbers: number[]
  fractions: Set<string>
  labels: Map<string, number[]>
} => {
  const numbers: number[] = []
  const fractions = new Set<string>()
  const labels = new Map<string, number[]>()
  for (const text of evidence) {
    for (const match of text.matchAll(NUMBER_PATTERN)) {
      const details = numericDetails(match[0])
      if (details) numbers.push(details.value)
    }
    for (const match of text.matchAll(/(?<![\w.])(\d+)\s*\/\s*(\d+)/gu)) {
      fractions.add(`${Number(match[1])}/${Number(match[2])}`)
    }
    for (const match of text.matchAll(
      /(?:^|[^\w])["']?(n|N|df|p|P)["']?\s*[=:]\s*([−-]?\d+(?:\.\d+)?)/giu
    )) {
      const details = numericDetails(match[2]!)
      if (!details) continue
      const label = match[1]!.toLowerCase() === 'n' ? 'n' : match[1]!.toLowerCase()
      const values = labels.get(label) ?? []
      values.push(details.value)
      labels.set(label, values)
    }
  }
  for (const text of evidence) {
    const sampleSizes = new Set<number>()
    for (const match of text.matchAll(
      /(?:^|[^\w])["']?(n|N|df|p|P)["']?\s*[=:]\s*([−-]?\d+(?:\.\d+)?)/giu
    )) {
      if (match[1]!.toLowerCase() === 'n') sampleSizes.add(Number(match[2]))
    }
    const distinctSampleSizes = [...sampleSizes].filter((value) => Number.isInteger(value))
    if (distinctSampleSizes.length !== 1) continue
    const sampleSize = distinctSampleSizes[0]!
    for (const match of text.matchAll(
      /\b(?:n[\s_-]*(?:neg|negative|pos|positive|reduced|missing)|reduced|missing)\s*[:=]\s*(\d+)\b/giu
    )) {
      const count = Number(match[1])
      if (count <= sampleSize) fractions.add(`${count}/${sampleSize}`)
    }
    if (/\ball\s+(?:negative|positive)\s*:\s*true\b/iu.test(text)) {
      fractions.add(`${sampleSize}/${sampleSize}`)
    }
  }
  return { numbers, fractions, labels }
}

export const notebookRunEvidenceTexts = (runs: readonly NotebookRunRecord[]): string[] => {
  const evidence: string[] = []
  for (const run of runs) {
    if (run.text?.stdout) evidence.push(run.text.stdout)
    for (const output of run.outputs ?? []) {
      if (output.type === 'stream') {
        if (output.name === 'stdout' && output.text) evidence.push(output.text)
      } else if (output.type === 'text') {
        if (output.text) evidence.push(output.text)
      } else if (output.type === 'json') {
        try {
          evidence.push(JSON.stringify(output.data))
        } catch {
          // Non-serializable structured values cannot support a textual numeric claim.
        }
      } else if (output.type === 'display') {
        for (const [mimeType, payload] of Object.entries(output.data)) {
          if (!mimeType.startsWith('image/') && typeof payload === 'string') {
            evidence.push(payload)
          }
        }
      }
    }
  }
  return evidence
}

export const shouldVerifyNotebookReport = (
  request: Pick<
    CreateArtifactVersionRequest,
    'filename' | 'contentType' | 'notebookSessionId' | 'producerRunId'
  >
): boolean => {
  if (!request.notebookSessionId || !request.producerRunId) return false
  const filename = request.filename.toLowerCase()
  const contentType = request.contentType?.toLowerCase()
  return (
    filename.endsWith('.md') ||
    filename.endsWith('.markdown') ||
    filename.endsWith('.txt') ||
    contentType === 'text/markdown' ||
    contentType === 'text/plain' ||
    contentType === 'text/x-markdown'
  )
}

export const verifyNotebookReportNumbers = (
  report: string,
  evidence: readonly string[]
): ReportNumericVerification => {
  const claims = reportNumericClaims(report)
  if (claims.length === 0) return { checked: 0, mismatches: [] }
  const available = evidenceNumbers(evidence)
  const mismatches = claims.filter((claim) => {
    if (claim.kind === 'fraction') return !available.fractions.has(claim.fraction ?? '')
    const value = claim.value
    const tolerance = claim.tolerance
    if (value === undefined || tolerance === undefined) return true
    if (claim.kind === 'integer' && claim.label) {
      return !(available.labels.get(claim.label) ?? []).some(
        (candidate) => Math.abs(candidate - value) < 1e-9
      )
    }
    return !available.numbers.some((candidate) => {
      const compared = claim.absolute ? Math.abs(candidate) : candidate
      const target = claim.absolute ? Math.abs(value) : value
      return Math.abs(compared - target) <= tolerance * (1 + Number.EPSILON) + Number.EPSILON
    })
  })
  return { checked: claims.length, mismatches }
}

export const assertNotebookReportNumbersTraceable = (
  report: string,
  evidence: readonly string[]
): void => {
  const { mismatches } = verifyNotebookReportNumbers(report, evidence)
  if (mismatches.length === 0) return
  const shown = mismatches
    .slice(0, 8)
    .map((claim) => `${claim.raw} (line ${claim.line})`)
    .join(', ')
  const remainder = mismatches.length > 8 ? `; ${mismatches.length - 8} more` : ''
  throw new Error(
    `Notebook report contains numeric results that cannot be traced to the executed Notebook output: ${shown}${remainder}. Recompute and print these values in Notebook, then copy the rounded result that appears in the execution output before writing the report again.`
  )
}
