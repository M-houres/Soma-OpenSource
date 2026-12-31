/* eslint-disable @typescript-eslint/explicit-function-return-type -- standalone metadata validator. */
// Shared validation for `soma.inputs` / `soma.outputs` frontmatter.
//
// These values are rendered in the resource catalog. A mechanically extracted table header
// ("File: Description"), a template placeholder ("User task description"), or a validation rule
// ("The input file must contain ...") is worse than an honest `not-declared`, because it looks
// like declared metadata while carrying no usable information.

const HEADER_WORDS = new Set([
  'best for',
  'category',
  'column',
  'config',
  'default',
  'description',
  'example',
  'extension',
  'extensions',
  'field',
  'file',
  'format',
  'group',
  'input',
  'interpretation',
  'item',
  'key',
  'kind',
  'level',
  'meaning',
  'method',
  'metric',
  'mode',
  'name',
  'notes',
  'option',
  'output',
  'parameter',
  'purpose',
  'required',
  'row',
  'source',
  'stage',
  'status',
  'step',
  'target',
  'tool',
  'tools',
  'type',
  'usage',
  'value',
  'what'
])

const FILE_EXTENSIONS =
  'bed|bam|bin|csv|cpipe|docx|gct|gfa|gff3|gz|h5|h5ad|html|js|json|loom|md|mjs|mtx|ods|pdf|png|pptx|py|qs|r|rda|rds|sh|svg|toml|tsv|txt|vcf|xls|xlsx|xml|yaml|yml|zip|zarr'
const FILE_TOKEN = new RegExp(`^[A-Za-z0-9_./{}$-]+\\.(?:${FILE_EXTENSIONS})\\b`, 'i')
const PATH_TOKEN = new RegExp(`^[A-Za-z0-9_./{}$-]*[/\\\\][^\\s]*\\.(?:${FILE_EXTENSIONS})\\b`, 'i')
const TABLE_ROW = new RegExp(`^([A-Za-z0-9_./{}$-]+\\.(?:${FILE_EXTENSIONS}))\\s*:\\s*.+$`, 'i')
const HEADER_PAIR = /^([A-Za-z][A-Za-z /()_-]{0,24}):\s*([A-Za-z][A-Za-z /()_-]{0,28})$/

const GENERIC_TEMPLATE =
  /objective or requested deliverable|inputs used and assumptions|workflow or decision path|core result|constraints,?\s*risks|caveats|unresolved items|primary output|optional output|format requirement|partially complete|every final response|requested deliverable|user task description|primary input material|output preference|all required files, identifiers|any domain constraints|expected output destination|include a short validation summary|return a short summary|if execution is partial|keep the final answer|what assumptions were made|whether .* completed successfully|the normalized input gene count|the main output directory|within the documented scope of the skill|short summary, the main deliverables|a clearly specified task goal|return a structured deliverable|if a file is produced/i

const REQUIREMENT =
  /\b(must|should|shall|ensure|requires?|verify|validate|never|always|avoid)\b|\bif\b.+\bthen\b|\bdo not\b|accept only|stop and ask|unless\b|only when\b/i

const INSTRUCTION =
  /^(trigger|mechanism|symptom|fix|why|note|example|usage|when|requests? to|execute|summarize|generate|return|use|run|upload|confirm|reuse|inspect|supply|resolve|select|choose|set|pass|call|install|download|configure|copy|save|write|read|parse|check|review|open|attach|enter|specify|define|describe|collect|prepare|provide|include|prefer|do not|never|always)\b/i

const RULE_SENTENCE = /^(all|any|each|every|when|if|rows|columns|values|missing|the)\b/i

const PARAMETER_NOTE = /^[a-z][a-z0-9_]*\s*=/
const CJK = /[\u3400-\u9fff]/
const CHECKLIST = /^\[\s*[xX ]?\s*\]\s+/
const IDENTIFIER_ACCESS = /^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*\[[^\]]+\]/

const clean = (value) =>
  String(value ?? '')
    .replace(/[*`]/g, '')
    .trim()

const isHeaderWord = (value) =>
  HEADER_WORDS.has(
    value
      .replace(/\s*\([^)]*\)/g, '')
      .trim()
      .toLowerCase()
  )

/**
 * Classify one declared input/output item.
 * @param {unknown} value
 * @returns {{ ok: boolean, value: string, reason?: string }}
 */
export const classifySomaIoItem = (value) => {
  const item = clean(value)
  if (!item) return { ok: false, value: item, reason: 'empty' }
  if (/^not-declared$/i.test(item)) return { ok: false, value: item, reason: 'placeholder' }

  const header = HEADER_PAIR.exec(item)
  if (header && isHeaderWord(header[1]) && isHeaderWord(header[2])) {
    return { ok: false, value: item, reason: 'table-header' }
  }

  const tableRow = TABLE_ROW.exec(item)
  if (tableRow) return { ok: true, value: tableRow[1], reason: 'table-row-path' }
  if (FILE_TOKEN.test(item)) return { ok: true, value: item }

  if (GENERIC_TEMPLATE.test(item)) return { ok: false, value: item, reason: 'generic-template' }
  if (CHECKLIST.test(item)) return { ok: false, value: item, reason: 'instruction' }
  if (PARAMETER_NOTE.test(item)) return { ok: false, value: item, reason: 'instruction' }
  if (!CJK.test(item) && INSTRUCTION.test(item)) {
    return { ok: false, value: item, reason: 'instruction' }
  }
  if (REQUIREMENT.test(item)) return { ok: false, value: item, reason: 'requirement' }
  if (!CJK.test(item) && item.length > 60 && /;$/.test(item)) {
    return { ok: false, value: item, reason: 'requirement' }
  }
  if (!CJK.test(item) && RULE_SENTENCE.test(item) && item.length > 50 && /[.!]$/.test(item)) {
    return { ok: false, value: item, reason: 'requirement' }
  }
  const labeled = /^[A-Za-z_][A-Za-z0-9_]*\s*(?:\([^)]*\))?\s*:/.test(item)
  if (item.length > 140 && !FILE_TOKEN.test(item) && !labeled) {
    return { ok: false, value: item, reason: 'too-long' }
  }

  return { ok: true, value: item }
}

/**
 * Drop unusable items while keeping the remaining declarations. When a field was clearly parsed
 * from a table, only file-like cells survive, because the other cells are column prose.
 * @param {unknown[] | null | undefined} values
 * @returns {{ items: string[], dropped: { value: string, reason: string }[], tableContext: boolean }}
 */
export const sanitizeSomaIoItems = (values) => {
  const dropped = []
  const kept = []
  let tableContext = false
  for (const raw of values ?? []) {
    const result = classifySomaIoItem(raw)
    if (result.reason === 'table-header') tableContext = true
    if (result.ok) kept.push(result.value)
    else dropped.push({ value: result.value, reason: result.reason ?? 'unknown' })
  }

  if (tableContext) {
    for (let index = kept.length - 1; index >= 0; index -= 1) {
      const value = kept[index]
      if (PATH_TOKEN.test(value) || FILE_TOKEN.test(value)) continue
      if (IDENTIFIER_ACCESS.test(value)) {
        kept[index] = value.split(/:\s/)[0]
        continue
      }
      dropped.push({ value, reason: 'table-row' })
      kept.splice(index, 1)
    }
  }

  const unique = [...new Set(kept)]
  for (const value of unique.slice(6)) dropped.push({ value, reason: 'over-limit' })
  return { items: unique.slice(0, 6), dropped, tableContext }
}

/**
 * @param {unknown[] | null | undefined} values
 * @returns {boolean}
 */
export const isCleanSomaIoField = (values) => sanitizeSomaIoItems(values).dropped.length === 0

const FLOW_LIST_START = (key) => new RegExp(`^([ \\t]+)${key}:[ \\t]*\\[`, 'm')

/**
 * Read a YAML flow sequence from Skill frontmatter. Values are JSON-style quoted strings and can
 * contain brackets, so a plain `[^\]]*` match would truncate the field.
 * @param {string} frontmatter
 * @param {string} key
 * @returns {string[] | null}
 */
export const readSomaIoField = (frontmatter, key) => {
  const start = FLOW_LIST_START(key).exec(frontmatter)
  if (!start) return null
  const open = start.index + start[0].length - 1
  let inString = false
  let escaped = false
  let close = -1
  for (let index = open + 1; index < frontmatter.length; index += 1) {
    const character = frontmatter[index]
    if (inString) {
      if (escaped) escaped = false
      else if (character === '\\') escaped = true
      else if (character === '"') inString = false
      continue
    }
    if (character === '"') inString = true
    else if (character === ']') {
      close = index
      break
    } else if (character === '\n') break
  }
  if (close < 0) return null
  const body = frontmatter.slice(open + 1, close)
  return [...body.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((item) => JSON.parse(`"${item[1]}"`))
}

/**
 * @param {string[]} items
 * @returns {string}
 */
export const formatSomaIoList = (items) =>
  `[${items.map((item) => JSON.stringify(item)).join(', ')}]`

/**
 * Replace one flow sequence in place, preserving indentation and the rest of the frontmatter.
 * @param {string} frontmatter
 * @param {string} key
 * @param {string[]} items
 * @returns {string}
 */
export const replaceSomaIoField = (frontmatter, key, items) => {
  const start = FLOW_LIST_START(key).exec(frontmatter)
  if (!start) return frontmatter
  const open = start.index + start[0].length - 1
  let inString = false
  let escaped = false
  let close = -1
  for (let index = open + 1; index < frontmatter.length; index += 1) {
    const character = frontmatter[index]
    if (inString) {
      if (escaped) escaped = false
      else if (character === '\\') escaped = true
      else if (character === '"') inString = false
      continue
    }
    if (character === '"') inString = true
    else if (character === ']') {
      close = index
      break
    }
  }
  if (close < 0) return frontmatter
  const lineStart = frontmatter.lastIndexOf('\n', start.index) + 1
  return (
    frontmatter.slice(0, lineStart) +
    `${start[1]}${key}: ${formatSomaIoList(items)}` +
    frontmatter.slice(close + 1)
  )
}
