export const OPEN_SCIENCE_DOMAIN_GROUP_IDS = [
  'packageRegistries',
  'nih',
  'genomics',
  'proteomics',
  'literature',
  'clinical'
] as const

export type OpenScienceDomainGroupId = (typeof OPEN_SCIENCE_DOMAIN_GROUP_IDS)[number]

export type OpenScienceDomainGroup = Readonly<{
  id: OpenScienceDomainGroupId
  domains: readonly string[]
  locked?: boolean
}>

export type TrustedPrivateDestination = Readonly<{
  hostname: string
  port: number
  protocol?: 'http' | 'https'
  /** Exact HTTP authority shared from a locally saved remote model provider. */
  sharedWithAgent?: true
  approvedAddresses: readonly string[]
}>

export type NetworkDestinationProtocol = 'http' | 'https'

export type NetworkDestinationGrant = Readonly<{
  id: string
  hostname: string
  port: number
  protocol?: NetworkDestinationProtocol
  approvedAddresses: readonly string[]
  scope: 'project' | 'global'
  projectId: string
  sessionId: string
  recordId: string
  createdAt: number
  revokedAt?: number
}>

export type NetworkDestinationGrantRequest = Readonly<{
  hostname: string
  port: number
  protocol: NetworkDestinationProtocol
  scope?: 'project' | 'global'
  projectId: string
  sessionId: string
  approvedAddresses?: readonly string[]
}>

export type NotebookNetworkApprovalState = 'pending' | 'continuing'

export type NotebookNetworkApprovalDecision =
  'allow-once' | 'allow-project' | 'always-allow' | 'deny'

export type NotebookPendingNetworkApproval = Readonly<{
  version: 1
  kind: 'notebook-network'
  requestId: string
  state: NotebookNetworkApprovalState
  decision?: NotebookNetworkApprovalDecision
  sessionId: string
  projectId: string
  hostname: string
  port: number
  protocol: NetworkDestinationProtocol
  runtime?: 'python' | 'r' | 'repl' | 'bash'
  commandFingerprint?: string
  commandSummary?: string
  executionId?: string
  agentFrameId?: string
  messageBranchId?: string
  promptMessageId?: string
  createdAt: number
  expiresAt: number
}>

export type PrivateDestinationRequest = Readonly<{ hostname: string; port: number }>
export type PrivateDestinationReview =
  | Readonly<{ ok: true; destination: TrustedPrivateDestination }>
  | Readonly<{ ok: false; reason: 'invalid' | 'ineligible' | 'dns' }>

export type NotebookNetworkSettings = Readonly<{
  trustedPrivateDestinations?: readonly TrustedPrivateDestination[]
  destinationGrants?: readonly NetworkDestinationGrant[]
  allowedDomains: readonly string[]
  disabledOpenScienceDomainGroups: readonly OpenScienceDomainGroupId[]
  disabledOpenScienceDomains: readonly string[]
}>

export type NotebookNetworkPolicy = Readonly<{
  trustedPrivateDestinations?: readonly TrustedPrivateDestination[]
  allowedDomains: readonly string[]
  askDomains: readonly string[]
  deniedDomains: readonly string[]
  deniedDomainReasons: Readonly<Record<string, string>>
}>
