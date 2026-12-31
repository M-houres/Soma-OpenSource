import type { DownloadProgress } from '@aipoch/resilient-download'
import {
  OPEN_SCIENCE_DOMAIN_GROUP_IDS,
  type OpenScienceDomainGroupId,
  type OpenScienceDomainGroup,
  type TrustedPrivateDestination,
  type NetworkDestinationGrant,
  type NetworkDestinationProtocol,
  type NotebookNetworkApprovalDecision,
  type NotebookPendingNetworkApproval,
  type NotebookNetworkSettings,
  type NotebookNetworkPolicy
} from './notebook-network-settings'
export { OPEN_SCIENCE_DOMAIN_GROUP_IDS } from './notebook-network-settings'
export type {
  OpenScienceDomainGroupId,
  OpenScienceDomainGroup,
  TrustedPrivateDestination,
  NetworkDestinationGrant,
  NetworkDestinationProtocol,
  NetworkDestinationGrantRequest,
  NotebookNetworkApprovalDecision,
  NotebookNetworkApprovalState,
  NotebookPendingNetworkApproval,
  PrivateDestinationRequest,
  PrivateDestinationReview,
  NotebookNetworkSettings,
  NotebookNetworkPolicy
} from './notebook-network-settings'
export type NotebookNetworkStatusReason =
  | 'linuxBubblewrapMissing'
  | 'macSeatbeltUnavailable'
  | 'runtimeFailure'
  | 'trustBundleInvalid'
  | 'windowsHostMissing'
  | 'windowsGatewayPortUnavailable'
  | 'windowsLoopbackMissing'
  | 'windowsNetworkFenceMissing'
  | 'windowsOwnershipMissing'
  | 'windowsProfileMissing'

export type NotebookRuntimeSetupPhase = 'checking' | 'downloading' | 'verifying'

export type NotebookNetworkStatus = Readonly<{
  windowsRuntimeSetup?: Readonly<{
    downloadBytes: number
    canCancel: boolean
    cancelled: boolean
    failure?: Readonly<{ component: 'node' | 'powershell'; phase: NotebookRuntimeSetupPhase }>
  }>
}> &
  (
    | Readonly<{
        kind: 'checking'
        runtimePreparation?: Readonly<{
          component: 'node' | 'powershell'
          phase: NotebookRuntimeSetupPhase
          download?: DownloadProgress
          received?: number
          total?: number
        }>
      }>
    | Readonly<{ kind: 'ready'; warnings: readonly NotebookNetworkStatusReason[] }>
    | Readonly<{
        kind: 'setupRequired'
        platform: 'linux' | 'win32'
        reasons: readonly NotebookNetworkStatusReason[]
      }>
    | Readonly<{ kind: 'unsupported'; platform: NodeJS.Platform }>
    | Readonly<{ kind: 'error'; reason: NotebookNetworkStatusReason }>
  )

export const DEFAULT_NOTEBOOK_NETWORK_SETTINGS: NotebookNetworkSettings = Object.freeze({
  allowedDomains: [],
  disabledOpenScienceDomainGroups: [],
  disabledOpenScienceDomains: []
})

export const normalizeNetworkHostname = (value: string): string | undefined => {
  if (typeof value !== 'string' || !value || value.length > 255 || value !== value.trim()) {
    return undefined
  }
  const trimmed = value.endsWith('.') ? value.slice(0, -1) : value
  const bracketed = trimmed.startsWith('[') && trimmed.endsWith(']')
  const candidate = bracketed ? trimmed.slice(1, -1) : trimmed
  if (
    !trimmed ||
    /[\s/\\?#*@]/.test(candidate) ||
    (candidate.includes(':') && !bracketed && candidate.split(':').length < 3)
  ) {
    return undefined
  }
  if (!candidate || candidate.includes('%')) return undefined
  let hostname: string
  try {
    hostname = new URL(`http://${candidate.includes(':') ? `[${candidate}]` : candidate}/`).hostname
      .toLowerCase()
      .replace(/^\[|\]$/g, '')
  } catch {
    return undefined
  }
  if (!hostname || hostname.length > 253) return undefined
  const ipv4 = hostname.split('.')
  const isIpv4 =
    ipv4.length === 4 &&
    ipv4.every((part) => /^\d{1,3}$/.test(part) && Number(part) >= 0 && Number(part) <= 255)
  const isIpv6 = hostname.includes(':')
  if (
    !isIpv4 &&
    !isIpv6 &&
    hostname
      .split('.')
      .some(
        (label) => !label || label.length > 63 || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label)
      )
  ) {
    return undefined
  }
  return hostname
}

export const formatNetworkHostname = (hostname: string): string =>
  hostname.includes(':') ? `[${hostname}]` : hostname

const normalizeApprovedAddresses = (value: unknown): string[] | undefined => {
  if (!Array.isArray(value) || value.length > 128) return undefined
  const normalized: string[] = []
  for (const entry of value) {
    if (typeof entry !== 'string' || entry.length > 45 || !/^[0-9a-f:.%]+$/i.test(entry)) {
      return undefined
    }
    const address = normalizeNetworkHostname(entry)
    if (!address) return undefined
    normalized.push(address)
  }
  return uniqueSorted(normalized)
}

export const normalizeDestinationGrants = (value: unknown): NetworkDestinationGrant[] => {
  if (!Array.isArray(value)) return []
  const ids = new Set<string>()
  const grants: NetworkDestinationGrant[] = []
  for (const entry of value) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return []
    const record = entry as Record<string, unknown>
    const hostname =
      typeof record.hostname === 'string' ? normalizeNetworkHostname(record.hostname) : undefined
    const approvedAddresses = normalizeApprovedAddresses(record.approvedAddresses)
    const protocol = record.protocol
    if (
      typeof record.id !== 'string' ||
      !record.id ||
      record.id.length > 256 ||
      ids.has(record.id) ||
      !hostname ||
      (!hostname.includes('.') && !hostname.includes(':')) ||
      !Number.isInteger(record.port) ||
      Number(record.port) < 1 ||
      Number(record.port) > 65_535 ||
      (protocol !== undefined && protocol !== 'http' && protocol !== 'https') ||
      !approvedAddresses ||
      (record.scope !== 'project' && record.scope !== 'global') ||
      !['projectId', 'sessionId', 'recordId'].every(
        (key) =>
          typeof record[key] === 'string' && record[key].length > 0 && record[key].length <= 256
      ) ||
      !Number.isSafeInteger(record.createdAt) ||
      Number(record.createdAt) < 0 ||
      (record.revokedAt !== undefined &&
        (!Number.isSafeInteger(record.revokedAt) || Number(record.revokedAt) < 0))
    ) {
      return []
    }
    ids.add(record.id)
    grants.push({
      id: record.id,
      hostname,
      port: Number(record.port),
      ...(protocol === 'http' || protocol === 'https' ? { protocol } : {}),
      approvedAddresses,
      scope: record.scope,
      projectId: record.projectId as string,
      sessionId: record.sessionId as string,
      recordId: record.recordId as string,
      createdAt: Number(record.createdAt),
      ...(record.revokedAt !== undefined ? { revokedAt: Number(record.revokedAt) } : {})
    })
  }
  return grants.sort(
    (left, right) =>
      left.hostname.localeCompare(right.hostname) ||
      left.port - right.port ||
      (left.protocol ?? 'https').localeCompare(right.protocol ?? 'https') ||
      left.scope.localeCompare(right.scope) ||
      left.projectId.localeCompare(right.projectId) ||
      left.id.localeCompare(right.id)
  )
}

const NOTEBOOK_APPROVAL_ID_MAX_LENGTH = 256
const NOTEBOOK_APPROVAL_SUMMARY_MAX_LENGTH = 160
const NOTEBOOK_APPROVAL_COMMAND_FINGERPRINT = /^[a-f0-9]{64}$/u
const NOTEBOOK_APPROVAL_RUNTIMES = new Set(['python', 'r', 'repl', 'bash'])
const NOTEBOOK_APPROVAL_DECISIONS = new Set<NotebookNetworkApprovalDecision>([
  'allow-once',
  'allow-project',
  'always-allow',
  'deny'
])

const boundedIdentity = (value: unknown): string | undefined =>
  typeof value === 'string' &&
  value.length > 0 &&
  value.length <= NOTEBOOK_APPROVAL_ID_MAX_LENGTH &&
  !value.includes('\0')
    ? value
    : undefined

export const normalizePendingNetworkApprovals = (
  value: unknown
): NotebookPendingNetworkApproval[] => {
  if (!Array.isArray(value) || value.length > 256) return []
  const requestIds = new Set<string>()
  const approvals: NotebookPendingNetworkApproval[] = []
  for (const entry of value) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return []
    const record = entry as Record<string, unknown>
    const requestId = boundedIdentity(record.requestId)
    const sessionId = boundedIdentity(record.sessionId)
    const projectId = boundedIdentity(record.projectId)
    const hostname =
      typeof record.hostname === 'string' ? normalizeNetworkHostname(record.hostname) : undefined
    const runtime =
      typeof record.runtime === 'string' && NOTEBOOK_APPROVAL_RUNTIMES.has(record.runtime)
        ? (record.runtime as NonNullable<NotebookPendingNetworkApproval['runtime']>)
        : undefined
    const commandFingerprint =
      typeof record.commandFingerprint === 'string' &&
      NOTEBOOK_APPROVAL_COMMAND_FINGERPRINT.test(record.commandFingerprint)
        ? record.commandFingerprint
        : undefined
    const commandSummary =
      typeof record.commandSummary === 'string' &&
      record.commandSummary.length > 0 &&
      record.commandSummary.length <= NOTEBOOK_APPROVAL_SUMMARY_MAX_LENGTH &&
      !/[\r\n\0]/u.test(record.commandSummary)
        ? record.commandSummary
        : undefined
    const state = record.state
    const decision =
      typeof record.decision === 'string' &&
      NOTEBOOK_APPROVAL_DECISIONS.has(record.decision as NotebookNetworkApprovalDecision)
        ? (record.decision as NotebookNetworkApprovalDecision)
        : undefined
    if (
      record.version !== 1 ||
      record.kind !== 'notebook-network' ||
      !requestId ||
      requestIds.has(requestId) ||
      !sessionId ||
      !projectId ||
      !hostname ||
      !Number.isInteger(record.port) ||
      Number(record.port) < 1 ||
      Number(record.port) > 65_535 ||
      (record.protocol !== 'http' && record.protocol !== 'https') ||
      (state !== 'pending' && state !== 'continuing') ||
      (decision !== undefined && state !== 'continuing') ||
      (record.runtime !== undefined && !runtime) ||
      (record.commandFingerprint !== undefined && !commandFingerprint) ||
      (record.commandSummary !== undefined && !commandSummary) ||
      !Number.isSafeInteger(record.createdAt) ||
      Number(record.createdAt) < 0 ||
      !Number.isSafeInteger(record.expiresAt) ||
      Number(record.expiresAt) <= Number(record.createdAt)
    ) {
      return []
    }
    const executionId =
      record.executionId === undefined ? undefined : boundedIdentity(record.executionId)
    const agentFrameId =
      record.agentFrameId === undefined ? undefined : boundedIdentity(record.agentFrameId)
    const messageBranchId =
      record.messageBranchId === undefined ? undefined : boundedIdentity(record.messageBranchId)
    const promptMessageId =
      record.promptMessageId === undefined ? undefined : boundedIdentity(record.promptMessageId)
    if (
      (record.executionId !== undefined && !executionId) ||
      (record.agentFrameId !== undefined && !agentFrameId) ||
      (record.messageBranchId !== undefined && !messageBranchId) ||
      (record.promptMessageId !== undefined && !promptMessageId)
    ) {
      return []
    }
    requestIds.add(requestId)
    approvals.push({
      version: 1,
      kind: 'notebook-network',
      requestId,
      state,
      ...(decision ? { decision } : {}),
      sessionId,
      projectId,
      hostname,
      port: Number(record.port),
      protocol: record.protocol,
      ...(runtime ? { runtime } : {}),
      ...(commandFingerprint ? { commandFingerprint } : {}),
      ...(commandSummary ? { commandSummary } : {}),
      ...(executionId ? { executionId } : {}),
      ...(agentFrameId ? { agentFrameId } : {}),
      ...(messageBranchId ? { messageBranchId } : {}),
      ...(promptMessageId ? { promptMessageId } : {}),
      createdAt: Number(record.createdAt),
      expiresAt: Number(record.expiresAt)
    })
  }
  return approvals.sort(
    (left, right) =>
      left.createdAt - right.createdAt || left.requestId.localeCompare(right.requestId)
  )
}

const SENSITIVE_COMMAND_FLAG =
  /(?:token|secret|password|passwd|auth|credential|cookie|session|key)/iu

// Persist only a bounded, non-reversible operational summary. Full shell text, arguments, file
// paths and URL paths never enter the approval store.
export const sanitizeNotebookNetworkCommandSummary = (command: string): string => {
  const normalized = command.replace(/\s+/gu, ' ').trim()
  if (!normalized) return 'command'
  const [first = 'command', ...tokens] = normalized.split(' ')
  const executable =
    first
      .replaceAll('\\', '/')
      .split('/')
      .at(-1)
      ?.replace(/\.exe$/iu, '') || 'command'
  const safeFlags = tokens
    .filter((token) => /^--[a-z][a-z0-9-]{0,32}$/iu.test(token))
    .filter((token) => !SENSITIVE_COMMAND_FLAG.test(token))
  const urlHosts = [...normalized.matchAll(/https?:\/\/([^/\s?#]+)/giu)]
    .map((match) => match[1]?.toLowerCase())
    .filter((host): host is string => Boolean(host))
  const parts = [
    executable,
    ...[...new Set(safeFlags)].slice(0, 3),
    ...[...new Set(urlHosts)].slice(0, 2)
  ]
  const summary = parts.join(' ').slice(0, NOTEBOOK_APPROVAL_SUMMARY_MAX_LENGTH).trim()
  return summary || 'command'
}

export const destinationGrantAllows = (
  grant: NetworkDestinationGrant,
  projectId: string,
  hostname: string,
  port: number,
  protocol: NetworkDestinationProtocol = 'https'
): boolean => {
  const normalized = normalizeNetworkHostname(hostname)
  return (
    grant.revokedAt === undefined &&
    (grant.scope === 'global' || grant.projectId === projectId) &&
    normalized === grant.hostname &&
    grant.port === port &&
    (grant.protocol ?? 'https') === protocol
  )
}

export const requiresNetworkDestinationGrant = (
  hostname: string,
  port: number,
  protocol: NetworkDestinationProtocol
): boolean => {
  const normalized = normalizeNetworkHostname(hostname)
  if (!normalized) return false
  const literalIp = normalized.includes(':') || /^\d+\.\d+\.\d+\.\d+$/.test(normalized)
  return protocol === 'http' || literalIp || (protocol === 'https' && port !== 443)
}

export const OPEN_SCIENCE_DOMAIN_GROUPS: readonly OpenScienceDomainGroup[] = Object.freeze([
  {
    id: 'packageRegistries',
    locked: true,
    domains: [
      'pypi.org',
      '*.pypi.org',
      'files.pythonhosted.org',
      'conda.anaconda.org',
      'repo.anaconda.com',
      'anaconda.org',
      '*.anaconda.org',
      '*.conda.io',
      ...AUTOMATIC_PACKAGE_MIRROR_DOMAINS,
      'cran.r-project.org',
      'cloud.r-project.org',
      'bioconductor.org',
      'www.bioconductor.org',
      'registry.npmjs.org',
      'github.com',
      '*.github.com',
      '*.githubusercontent.com'
    ]
  },
  {
    id: 'nih',
    domains: ['*.ncbi.nlm.nih.gov', '*.nih.gov', 'cactus.nci.nih.gov']
  },
  {
    id: 'genomics',
    domains: [
      'rest.ensembl.org',
      'grch37.rest.ensembl.org',
      '*.ensembl.org',
      'reactome.org',
      '*.reactome.org',
      'rest.kegg.jp',
      '*.kegg.jp',
      'cellguide.cellxgene.cziscience.com',
      'gnomad.broadinstitute.org',
      'gtexportal.org',
      'jaspar.elixir.no',
      'www.encodeproject.org',
      'mygene.info',
      'rfam.org',
      'www.cbioportal.org',
      'sparql.rhea-db.org',
      'bindingdb.org',
      'www.bindingdb.org',
      'r12.finngen.fi',
      'pheweb.jp',
      'api.genome.ucsc.edu',
      'unibind.uio.no'
    ]
  },
  {
    id: 'proteomics',
    domains: [
      'rest.uniprot.org',
      '*.uniprot.org',
      'string-db.org',
      '*.string-db.org',
      '*.ebi.ac.uk',
      'search.foldseek.com',
      'rcsb.org',
      '*.rcsb.org',
      '*.proteinatlas.org'
    ]
  },
  {
    id: 'literature',
    domains: [
      'api.semanticscholar.org',
      'api.biorxiv.org',
      'www.biorxiv.org',
      'api.crossref.org',
      'doi.org',
      'api.openalex.org',
      'arxiv.org',
      '*.arxiv.org'
    ]
  },
  {
    id: 'clinical',
    domains: [
      'api.fda.gov',
      'clinicaltrials.gov',
      '*.clinicaltrials.gov',
      'api.clinpgx.org',
      'api.platform.opentargets.org',
      'cancer.sanger.ac.uk',
      'actionability.clinicalgenome.org',
      'search.clinicalgenome.org',
      'erepo.genome.network',
      'civicdb.org',
      'api.grants.gov',
      'www.antibodyregistry.org',
      'cartblanche22.docking.org',
      'files.docking.org'
    ]
  }
])

const uniqueSorted = <Value extends string>(values: readonly Value[]): Value[] =>
  [...new Set(values)].sort()

const isOpenScienceDomainGroupId = (value: unknown): value is OpenScienceDomainGroupId =>
  typeof value === 'string' && (OPEN_SCIENCE_DOMAIN_GROUP_IDS as readonly string[]).includes(value)

const isIpv4Literal = (hostname: string): boolean => {
  const parts = hostname.split('.')
  return (
    parts.length === 4 &&
    parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) >= 0 && Number(part) <= 255)
  )
}

const isReservedHostname = (hostname: string): boolean =>
  hostname === 'localhost' ||
  hostname.endsWith('.localhost') ||
  isIpv4Literal(hostname) ||
  hostname.includes(':')

export type DomainValidationResult =
  | Readonly<{ ok: true; hostname: string }>
  | Readonly<{ ok: false; reason: 'empty' | 'format' | 'reserved' }>

export const domainPatternMatches = (pattern: string, hostname: string): boolean => {
  if (pattern.startsWith('*.')) {
    const suffix = pattern.slice(2)
    if (!suffix.includes('*')) return hostname !== suffix && hostname.endsWith(`.${suffix}`)
    const suffixExpression = suffix
      .split('*')
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('[^.]+')
    return new RegExp(`^(?:[^.]+\\.)+${suffixExpression}$`).test(hostname)
  }
  if (pattern.includes('*')) {
    const expression = pattern
      .split('*')
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('[^.]+')
    return new RegExp(`^${expression}$`).test(hostname)
  }
  return pattern === hostname
}

export const notebookNetworkSettingsAllowDomain = (
  settings: NotebookNetworkSettings,
  hostname: string
): boolean => {
  const normalized = hostname.toLowerCase().replace(/\.$/, '')
  const policy = buildNotebookNetworkPolicy(settings)
  return (
    policy.allowedDomains.includes(normalized) ||
    (!policy.askDomains.some((pattern) => domainPatternMatches(pattern, normalized)) &&
      policy.allowedDomains.some((pattern) => domainPatternMatches(pattern, normalized)))
  )
}

export const validateCustomAllowedDomain = (value: string): DomainValidationResult => {
  if (!value) return { ok: false, reason: 'empty' }
  if (value !== value.trim() || /[\s/:\\?#*@]/.test(value) || value.includes('*')) {
    return { ok: false, reason: 'format' }
  }

  let hostname: string
  try {
    hostname = new URL(`http://${value}`).hostname.toLowerCase().replace(/\.$/, '')
  } catch {
    return { ok: false, reason: 'format' }
  }

  if (
    !hostname ||
    hostname.length > 253 ||
    hostname
      .split('.')
      .some((label) => !label || label.length > 63 || !/^[a-z0-9-]+$/.test(label)) ||
    hostname.split('.').some((label) => label.startsWith('-') || label.endsWith('-'))
  ) {
    return { ok: false, reason: 'format' }
  }
  if (isReservedHostname(hostname)) return { ok: false, reason: 'reserved' }
  if (!hostname.includes('.')) return { ok: false, reason: 'format' }
  return { ok: true, hostname }
}

const normalizeAllowedDomains = (value: unknown): string[] => {
  if (!Array.isArray(value)) return []
  return uniqueSorted(
    value.flatMap((entry) => {
      if (typeof entry !== 'string') return []
      const result = validateCustomAllowedDomain(entry)
      return result.ok ? [result.hostname] : []
    })
  )
}

export const normalizeNotebookNetworkSettings = (value: unknown): NotebookNetworkSettings => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return DEFAULT_NOTEBOOK_NETWORK_SETTINGS
  }
  const record = value as Record<string, unknown>
  const disabledGroups = Array.isArray(record.disabledOpenScienceDomainGroups)
    ? uniqueSorted(
        record.disabledOpenScienceDomainGroups.filter(
          (value): value is OpenScienceDomainGroupId =>
            isOpenScienceDomainGroupId(value) &&
            !OPEN_SCIENCE_DOMAIN_GROUPS.find((group) => group.id === value)?.locked
        )
      )
    : []
  const builtInDomains = new Set(
    OPEN_SCIENCE_DOMAIN_GROUPS.filter((group) => !group.locked).flatMap((group) => group.domains)
  )
  const disabledDomains = Array.isArray(record.disabledOpenScienceDomains)
    ? uniqueSorted(
        record.disabledOpenScienceDomains.filter(
          (domain): domain is string => typeof domain === 'string' && builtInDomains.has(domain)
        )
      )
    : []

  return {
    ...(Array.isArray(record.trustedPrivateDestinations)
      ? {
          trustedPrivateDestinations: normalizeTrustedPrivateDestinations(
            record.trustedPrivateDestinations
          )
        }
      : {}),
    ...(Array.isArray(record.destinationGrants)
      ? { destinationGrants: normalizeDestinationGrants(record.destinationGrants) }
      : {}),
    allowedDomains: normalizeAllowedDomains(record.allowedDomains),
    disabledOpenScienceDomainGroups: disabledGroups,
    disabledOpenScienceDomains: disabledDomains
  }
}

export const buildNotebookNetworkPolicy = (
  settings: NotebookNetworkSettings
): NotebookNetworkPolicy => {
  const disabledGroups = new Set(settings.disabledOpenScienceDomainGroups)
  const disabledDomains = new Set(settings.disabledOpenScienceDomains)
  const askDomains = uniqueSorted(
    OPEN_SCIENCE_DOMAIN_GROUPS.flatMap((group) =>
      group.locked
        ? []
        : group.domains.filter(
            (domain) => disabledGroups.has(group.id) || disabledDomains.has(domain)
          )
    )
  )
  const builtIn = OPEN_SCIENCE_DOMAIN_GROUPS.filter(
    (group) => group.locked || !disabledGroups.has(group.id)
  )
    .flatMap((group) => group.domains)
    .filter(
      (domain) =>
        OPEN_SCIENCE_DOMAIN_GROUPS.find((group) => group.domains.includes(domain))?.locked ||
        !askDomains.some((pattern) => domainPatternMatches(pattern, domain))
    )

  return {
    ...(settings.trustedPrivateDestinations?.length
      ? { trustedPrivateDestinations: settings.trustedPrivateDestinations }
      : {}),
    allowedDomains: uniqueSorted([...builtIn, ...settings.allowedDomains]),
    // Exact custom approvals override these automatic-access exclusions. Remove matching
    // built-in exact rules above so they cannot masquerade as explicit approvals.
    askDomains,
    deniedDomains: [],
    deniedDomainReasons: {}
  }
}
import { AUTOMATIC_PACKAGE_MIRROR_DOMAINS } from './mirror'

// Shape validation only: the main/runtime owner classifies addresses and rechecks DNS.
export const normalizeTrustedPrivateDestinations = (
  value: unknown
): TrustedPrivateDestination[] => {
  if (!Array.isArray(value)) return []
  const entries = new Map<string, TrustedPrivateDestination>()
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const record = item as Record<string, unknown>
    const { hostname, approvedAddresses, protocol } = record
    const port = record.port
    const sharedWithAgent = record.sharedWithAgent === true
    if (protocol !== undefined && protocol !== 'http' && protocol !== 'https') continue
    if (sharedWithAgent && protocol !== 'http') continue
    const host = typeof hostname === 'string' ? validateCustomAllowedDomain(hostname) : undefined
    if (
      !host?.ok ||
      typeof port !== 'number' ||
      !Number.isInteger(port) ||
      port < 1 ||
      port > 65535 ||
      !Array.isArray(approvedAddresses) ||
      (sharedWithAgent ? approvedAddresses.length !== 0 : !approvedAddresses.length) ||
      !approvedAddresses.every((address) => typeof address === 'string' && address.length <= 45)
    )
      continue
    // Manual private services and provider-shared public HTTP destinations are distinct
    // classifications even when they target the same authority.
    const key = `${protocol ?? 'any'}:${host.hostname}:${port}:${sharedWithAgent ? 'shared' : 'private'}`
    // Duplicate records must never combine into a wider grant.
    if (entries.has(key)) return []
    entries.set(key, {
      hostname: host.hostname,
      port,
      ...(protocol === 'http' || protocol === 'https' ? { protocol } : {}),
      ...(sharedWithAgent ? { sharedWithAgent: true as const } : {}),
      approvedAddresses: uniqueSorted(approvedAddresses)
    })
  }
  return [...entries.values()].sort(
    (a, b) =>
      a.hostname.localeCompare(b.hostname) ||
      a.port - b.port ||
      (a.protocol ?? 'any').localeCompare(b.protocol ?? 'any') ||
      Number(Boolean(a.sharedWithAgent)) - Number(Boolean(b.sharedWithAgent))
  )
}
