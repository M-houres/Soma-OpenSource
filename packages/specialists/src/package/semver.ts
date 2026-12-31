type Version = { major: number; minor: number; patch: number; prerelease: readonly string[] }

const VERSION =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/

const parseVersion = (value: string): Version | undefined => {
  const match = VERSION.exec(value)
  if (!match) return undefined
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4]?.split('.') ?? []
  }
}

const compare = (left: Version, right: Version): number => {
  for (const key of ['major', 'minor', 'patch'] as const) {
    if (left[key] !== right[key]) return left[key] < right[key] ? -1 : 1
  }
  if (left.prerelease.length === 0 || right.prerelease.length === 0) {
    return left.prerelease.length === right.prerelease.length
      ? 0
      : left.prerelease.length === 0
        ? 1
        : -1
  }
  const length = Math.max(left.prerelease.length, right.prerelease.length)
  for (let index = 0; index < length; index += 1) {
    const leftPart = left.prerelease[index]
    const rightPart = right.prerelease[index]
    if (leftPart === rightPart) continue
    if (leftPart === undefined) return -1
    if (rightPart === undefined) return 1
    const leftNumber = /^\d+$/.test(leftPart) ? Number(leftPart) : undefined
    const rightNumber = /^\d+$/.test(rightPart) ? Number(rightPart) : undefined
    if (leftNumber !== undefined && rightNumber !== undefined)
      return leftNumber < rightNumber ? -1 : 1
    if (leftNumber !== undefined) return -1
    if (rightNumber !== undefined) return 1
    return leftPart < rightPart ? -1 : 1
  }
  return 0
}

export const compareSemver = (leftValue: string, rightValue: string): number | undefined => {
  const left = parseVersion(leftValue)
  const right = parseVersion(rightValue)
  return left && right ? compare(left, right) : undefined
}

type Comparator =
  | { kind: 'all' }
  | { kind: 'exact'; value: Version }
  | { kind: 'range'; min?: Version; minInclusive?: boolean; max?: Version; maxInclusive?: boolean }
  | { kind: 'not'; value: Version }

const makeVersion = (major: number, minor: number, patch: number): Version => ({
  major,
  minor,
  patch,
  prerelease: []
})

const parseExactOrWildcard = (token: string): Comparator | undefined => {
  if (token === '*' || token === 'x' || token === 'X') return { kind: 'all' }
  if (/[+-]/.test(token)) {
    const parsed = parseVersion(token.replace(/^v/, ''))
    return parsed ? { kind: 'exact', value: parsed } : undefined
  }
  const parts = token.replace(/^v/, '').split('.')
  if (parts.length < 1 || parts.length > 3) return undefined
  const wildcardAt = parts.findIndex((part) => ['*', 'x', 'X'].includes(part))
  if (wildcardAt === 0) return { kind: 'all' }
  const numeric = parts.slice(0, wildcardAt === -1 ? parts.length : wildcardAt)
  if (numeric.some((part) => !/^(0|[1-9]\d*)$/.test(part))) return undefined
  if (
    wildcardAt !== -1 &&
    parts.slice(wildcardAt).some((part) => !['*', 'x', 'X'].includes(part))
  ) {
    return undefined
  }
  const [major, minor, patch] = numeric.map(Number)
  if (wildcardAt === -1 && numeric.length === 3) {
    return { kind: 'exact', value: makeVersion(major, minor, patch) }
  }
  if (numeric.length === 1) {
    return {
      kind: 'range',
      min: makeVersion(major, 0, 0),
      minInclusive: true,
      max: makeVersion(major + 1, 0, 0),
      maxInclusive: false
    }
  }
  if (numeric.length === 2) {
    return {
      kind: 'range',
      min: makeVersion(major, minor, 0),
      minInclusive: true,
      max: makeVersion(major, minor + 1, 0),
      maxInclusive: false
    }
  }
  return undefined
}

const parseComparator = (token: string): Comparator | undefined => {
  const match = /^(\^|~|>=|<=|>|<|=|!=)(.+)$/.exec(token)
  if (!match) return parseExactOrWildcard(token)
  const operator = match[1]
  const operand = parseVersion(match[2].replace(/^v/, ''))
  if (!operand) return undefined
  if (operator === '=') return { kind: 'exact', value: operand }
  if (operator === '!=') return { kind: 'not', value: operand }
  if (operator === '>=') return { kind: 'range', min: operand, minInclusive: true }
  if (operator === '>') return { kind: 'range', min: operand, minInclusive: false }
  if (operator === '<=') return { kind: 'range', max: operand, maxInclusive: true }
  if (operator === '<') return { kind: 'range', max: operand, maxInclusive: false }
  if (operator === '~') {
    return {
      kind: 'range',
      min: operand,
      minInclusive: true,
      max: makeVersion(operand.major, operand.minor + 1, 0),
      maxInclusive: false
    }
  }
  const upper =
    operand.major > 0
      ? makeVersion(operand.major + 1, 0, 0)
      : operand.minor > 0
        ? makeVersion(0, operand.minor + 1, 0)
        : makeVersion(0, 0, operand.patch + 1)
  return { kind: 'range', min: operand, minInclusive: true, max: upper, maxInclusive: false }
}

const parseComparatorSet = (group: string): readonly Comparator[] | undefined => {
  const hyphen = group.split(/\s+-\s+/)
  if (hyphen.length > 1) {
    if (hyphen.length !== 2) return undefined
    const min = parseVersion(hyphen[0].replace(/^v/, ''))
    const max = parseVersion(hyphen[1].replace(/^v/, ''))
    if (!min || !max) return undefined
    return [{ kind: 'range', min, minInclusive: true, max, maxInclusive: true }]
  }
  const tokens = group.split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return undefined
  const comparators: Comparator[] = []
  for (const token of tokens) {
    const comparator = parseComparator(token)
    if (!comparator) return undefined
    comparators.push(comparator)
  }
  return comparators
}

const parseRange = (range: string): readonly (readonly Comparator[])[] | undefined => {
  const groups = range
    .trim()
    .split('||')
    .map((group) => group.trim())
  if (groups.length === 0 || groups.some((group) => !group)) return undefined
  const parsed: Array<readonly Comparator[]> = []
  for (const group of groups) {
    const comparators = parseComparatorSet(group)
    if (!comparators) return undefined
    parsed.push(comparators)
  }
  return parsed
}

const matchesComparator = (candidate: Version, comparator: Comparator): boolean => {
  if (comparator.kind === 'all') return true
  if (comparator.kind === 'exact') return compare(candidate, comparator.value) === 0
  if (comparator.kind === 'not') return compare(candidate, comparator.value) !== 0
  if (comparator.min) {
    const order = compare(candidate, comparator.min)
    if (order < 0 || (order === 0 && comparator.minInclusive !== true)) return false
  }
  if (comparator.max) {
    const order = compare(candidate, comparator.max)
    if (order > 0 || (order === 0 && comparator.maxInclusive !== true)) return false
  }
  return true
}

export const isValidSemverRange = (range: string): boolean => parseRange(range) !== undefined

export const satisfiesSemverRange = (candidateVersion: string, range: string): boolean => {
  const candidate = parseVersion(candidateVersion)
  const groups = parseRange(range)
  if (!candidate || !groups) return false
  return groups.some((comparators) =>
    comparators.every((comparator) => matchesComparator(candidate, comparator))
  )
}
