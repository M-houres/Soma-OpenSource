import { isAgentAuthenticationRequired } from './agent-authentication-error'
import { isAgentSetupRequired, resolveAgentSetupRecovery } from './agent-setup-error'
import {
  clearWorkspaceOperationError,
  useWorkspaceOperationErrors
} from '@/lib/acp/workspace-operation-error'
import {
  PackageExportProgressButton,
  PackageOperationIndicator
} from '@/components/SessionPackageOperation'
import { forkSession, sessionForkAvailable } from '@/lib/session-fork'
import { useNavigationStore } from '@/stores/navigation-store'
import { useSessionPendingInteractions } from '@/hooks/useSessionPendingInteractions'
import type { NativeSendWaitGuidance } from './native-send-guidance'
import { sessionExportLocked, usePackageOperationStore } from '@/stores/package-operation-store'
import { replayAnnotationTarget } from '../../../../shared/replay-reference'
import { composerContextRowClassName } from './SessionDiscussionBar'
import { SessionDiscussionButton } from './SessionDiscussionButton'
import { SessionDiscussionSource } from './SessionDiscussionSource'
import { SessionHeaderMenu } from './SessionHeaderMenu'
import { SessionInfoPopover } from './SessionInfoPopover'
import { AnnotationTransferSource } from './annotations/AnnotationTransferSource'
import { useAnnotationDrop } from './annotations/use-annotation-drop'
import { mentionProjectFile } from './project-file-mention'
import { UnavailablePlanNotice } from './session-plan/UnavailablePlanNotice'
import { sideChatBlock, sideChatBlockMessage } from './side-chat-availability'
import { useProjectFileMentionDrop } from './use-project-file-mention-drop'
import { activateSessionReplay } from './workspace-session-actions'
import { ProjectResourceLockDialog } from './ProjectResourceLockDialog'
import {
  isProjectResourceLockMessage,
  OPERATION_FAILED_MESSAGE,
  PROJECT_RESOURCES_MISMATCH_MESSAGE,
  PROJECT_RESOURCES_MISSING_MESSAGE
} from '../../../../shared/public-error'
import {
  isMissingSessionErrorMessage,
  SESSION_UNAVAILABLE_MESSAGE
} from '../../../../shared/session-availability'
import { userFacingErrorMessage } from '@/lib/user-facing-error'

/* Hallmark · pre-emit critique: P5 H5 E5 S5 R5 V4 */
import { ProjectPackageDropZone } from '@/components/ProjectPackageDropZone'
import { DiagnosticDetails } from '@/components/diagnostic-details'
import { ErrorNotice } from '@/components/error-notice'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { ResizablePanel } from '@/components/ui/resizable'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { sessionPackageImportAvailable } from '@/lib/session-package-capabilities'
import { cn } from '@/lib/utils'
import { ConnectorCredentialControls } from '@/pages/settings/ConnectorCredentialDialog'
import {
  collapseSomaInstalledSkillDuplicates,
  presentConnectorName,
  presentSkillName
} from '@/pages/soma/resource-catalog'
import { GoalModePanel, type GoalDraft } from './composer/GoalModePanel'
import { SomaResearchDataPicker } from './composer/SomaResearchDataPicker'
import { useSomaAccountGate } from '@/pages/soma/soma-account-gate-context'
import {
  ensureSomaManagedModelProvider,
  providerRequiresSomaAccount
} from '@/pages/soma/ensure-soma-managed-provider'
import { ComposerResourceRecommendations } from './ComposerResourceRecommendations'
import {
  appendArtifactMention,
  appendComposerDoc,
  docFromText,
  docToSkillIds,
  docToText,
  pastedTextAttachmentDomId,
  pastedTextPreviewName,
  type ComposerDoc,
  type ComposerPastedTextNode
} from './composer/composer-doc'
import {
  consumeSomaGlobalSkillDraft,
  peekSomaGlobalSkillDraft
} from '@/pages/soma/soma-global-skill-draft'
import { openSomaSkillDetail, openSomaSkillLibrary } from '@/pages/soma/soma-resource-search-intent'
import { openSomaSpecialistLibrary } from '@/pages/soma/soma-specialist-library'
import {
  createSessionPlanPreviewItem,
  usePreviewWorkbenchStore
} from '@/stores/preview-workbench-store'
import {
  projectSessionActionability,
  useSessionStore,
  type ChatSession
} from '@/stores/session-store'
import { useSettingsStore } from '@/stores/settings-store'
import { useSpecialistStore } from '@/stores/specialist-store'
import { useUpdateStore } from '@/stores/update-store'
import { isSomaGoalModeEnabled } from '@/pages/soma/soma-goal-mode-gate'
import { useSomaPublicConfig } from '@/pages/soma/soma-public-config-context'
import { resolveRendererSpecialistSkills } from '@/lib/specialist-capability-scope'
import type { TFunction } from 'i18next'
import { APP } from '../../../../shared/app-config'
import type { SessionGoal, SessionGoalCompletion } from '../../../../shared/session-goal'
import {
  AlertTriangle,
  ArrowUp,
  BookMarked,
  BookOpen,
  ChartNoAxesCombined,
  ChevronDown,
  ChevronRight,
  Check,
  CircleHelp,
  Database,
  FileText,
  Flag,
  GitBranch,
  Lightbulb,
  ListChecks,
  Loader2,
  LockKeyhole,
  Menu,
  MessageCircleMore,
  PanelRight,
  Play,
  Plus,
  RotateCcw,
  ScanEye,
  Server,
  Square,
  Stethoscope,
  X
} from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useWorkspaceSendStorageSlow } from '@/lib/acp/workspace-send-storage-state'
import type {
  DelegatedWorkUnavailableReason,
  ElicitationAnswer,
  ElicitationProjection,
  ElicitationResponse,
  PendingElicitationRequest
} from '../../../../shared/acp'
import type {
  AcpPermissionGrant,
  AcpPermissionRequest
} from '../../../../shared/acp-permission-contract'
import type { AcpContextUsage } from '../../../../shared/acp-usage-contract'
import type { TextAnnotation } from '../../../../shared/annotation-contract'
import { validateAnnotations, type AnnotationValidationError } from '../../../../shared/annotations'
import type { LinkedFolderFileReference } from '../../../../shared/artifacts'
import type { ResearchSourceReference } from '../../../../shared/session-message-contract'
import type { RefreshProjectResourceLockResult } from '../../../../shared/projects'
import { isClaudeCliCompatibilityError } from '../../../../shared/claude-runtime'
import {
  isCodexCliCompatibilityError,
  isUnsupportedCodexAcpVersionError
} from '../../../../shared/codex-runtime'
import type { JobSummary } from '../../../../shared/compute'
import type { NotebookSessionReference } from '../../../../shared/notebook'
import type {
  PermissionProfileId,
  SessionPermissionProfileState
} from '../../../../shared/permission-profiles'
import {
  VISION_MODEL_NOT_CONFIGURED_MESSAGE,
  MCP_SERVER_STARTUP_TIMEOUT_MESSAGE,
  isReportableRunFailure,
  visionRunFailureMessage
} from '../../../../shared/run-error-classification'
import {
  MAX_SESSION_PDF_CONTEXTS,
  latestOutcomePrompt,
  resolvePreparationNoticeBaseline
} from '../../../../shared/session-persistence'
import type {
  ConnectorCredentialRequest,
  SessionAgentConfiguration
} from '../../../../shared/settings'
import { MAX_UPLOAD_FILE_BYTES, formatUploadSizeLimit } from '../../../../shared/uploads'
import { getAvatarColor } from '../settings/specialist-icons'
import { BackgroundTasksChip } from './BackgroundTasksChip'
import { ComposerAgentControlsMenu } from './ComposerAgentControlsMenu'
import { ComposerPermissionModePicker } from './ComposerPermissionModePicker'
import { ComposerSpecialistPicker } from './ComposerSpecialistPicker'
import { ComposerContextUsage } from './ComposerContextUsage'
import { ComposerMessageQueueContent, ComposerMessageQueueTrigger } from './ComposerMessageQueue'
import { ComposerModelPicker } from './ComposerModelPicker'
import { ComposerYourFilesMenu } from './ComposerYourFilesMenu'
import { ContextWindowDialog } from './ContextWindowDialog'
import {
  NewConversationIntro,
  NewConversationStart,
  SessionPackageEntryRow
} from './EmptyConversationBanner'
import { ExtensionPreservingFileName } from './ExtensionPreservingFileName'
import type { ResearchStartRecommendation } from './research-start-recommendations'
import { PermissionApprovalControls } from './PermissionApprovalControls'
import { ReadingContextPicker } from './ReadingContextPicker'
import { ResizableBottomPanel } from './ResizableBottomPanel'
import { SessionBackgroundActivity } from './SessionBackgroundActivity'
import { SessionInterruptedBanner } from './SessionInterruptedBanner'
import { SessionSwitchSkeleton } from './SessionSwitchSkeleton'
import { SubagentAvailabilityNotice, SubagentsBar } from './SubagentReleaseSurfaces'
import { TurnOutcomeNotice, type TurnOutcomeActions } from './TurnOutcomeNotice'
import { WorkspaceDelegatedQuestionCard } from './WorkspaceDelegatedQuestionCard'
import { WorkspaceElicitationCard } from './WorkspaceElicitationCard'
import { WorkspaceMessageScroller } from './WorkspaceMessageScroller'
import { AnnotationDraftCards } from './annotations/AnnotationCards'
import { requestAnnotationReveal } from './annotations/annotation-reveal'
import { annotationValidationMessage } from './annotations/annotation-validation-message'
import { localizeImageAnnotationSourceError } from './annotations/image-annotation-source-validation'
import { BookmarksPopover } from './bookmarks/BookmarksPopover'
import { useBookmarks } from './bookmarks/bookmark-context'
import { FOCUS_COMPOSER_EVENT, requestComposerFocus } from './composer-focus-events'
import { ComposerEditor } from './composer/ComposerEditor'
import {
  buildErrorReportMailto,
  classifySomaRunFailure,
  isInsufficientBalanceRunFailure,
  isWindowsProtectedRuntimeAclDenied,
  isWindowsProtectedRuntimeFailure,
  normalizeRunFailureError,
  resolveSessionSubject,
  somaGatewayErrorKey
} from './error-report'
import {
  advanceInsufficientBalanceTopUp,
  claimInsufficientBalanceTopUpPrompt,
  type InsufficientBalanceTopUpTracker
} from './insufficient-balance-topup'
import { localizeSkillAdmissionError, resolveSkillAdmissionRecovery } from './skill-admission-error'
import { FileTypeIcon } from './file-type-icon'
import { workspaceHandoffLifecycleClient } from './handoff-lifecycle-source'
import { PlanProgressChip, WorkspacePlanCard } from './session-plan/SessionPlanSurfaces'
import { selectActiveBranchPlan } from './session-plan/active-branch-plan'
import { isPlanProgressVisible } from './session-plan/plan-progress'
import { respondToSessionPlan } from './session-plan/respond-to-session-plan'
import {
  projectDelegatedQuestionQueue,
  projectSessionSubagents
} from './subagent-release-projection'
import type { ConversationSubmissions } from './use-conversation-submissions'
import { useSessionBackgroundTasks } from './use-session-background-tasks'
import { type SideChatController } from './use-side-chat-controller'
import type { WorkspaceComposerController } from './workspace-composer-controller'
import type { WorkspaceConversationController } from './workspace-conversation-controller'
import { resolveCurrentTurnOutcomeItem } from './workspace-conversation-timeline'
import { WorkspaceMessageEditStateProvider } from './workspace-message-edit-state'
import type { WorkspaceSessionController } from './workspace-session-controller'
import { resolveSessionRecoveryPresentation } from './workspace-session-recovery'

const localizeVisionRunFailure = (
  error: string | null | undefined,
  t: TFunction
): string | undefined => {
  switch (visionRunFailureMessage(error)) {
    case VISION_MODEL_NOT_CONFIGURED_MESSAGE:
      return t(
        "The selected model doesn't support images. Configure a Vision model in Settings > Model to enable image support."
      )
    case 'The attached image is too large to prepare for the Vision model.':
      return t('The attached image is too large to prepare for the Vision model.')
    case 'The attached image is invalid.':
      return t('The attached image is invalid.')
    case 'The current images exceed the Vision evidence request budget.':
      return t('The current images exceed the Vision evidence request budget.')
    case 'The current Vision evidence exceeds the request budget.':
      return t('The current Vision evidence exceeds the request budget.')
    case 'The Vision model returned invalid image evidence.':
      return t('The Vision model returned invalid image evidence.')
    default:
      return undefined
  }
}

const composerInteractiveTransitionClassName = 'transition-colors duration-200 ease-out'

const conversationHeaderIconButtonClassName = cn(
  'grid size-8 shrink-0 place-items-center rounded-lg text-text-300 hover:bg-surface-control-hover hover:text-text-000 focus-visible:keyboard-focus',
  composerInteractiveTransitionClassName
)

const composerIconButtonClassName = cn(
  'flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-text-300 hover:bg-bg-200 hover:text-text-100 focus-visible:keyboard-focus disabled:cursor-not-allowed disabled:opacity-50',
  composerInteractiveTransitionClassName
)

const composerSplitSendPrimaryButtonClassName = cn(
  "relative h-8 w-8 rounded-l-md rounded-r-none border-0 bg-transparent bg-clip-border text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground focus-visible:keyboard-focus disabled:cursor-not-allowed disabled:opacity-100 disabled:hover:bg-transparent [@media(pointer:coarse)]:before:absolute [@media(pointer:coarse)]:before:-inset-y-1.5 [@media(pointer:coarse)]:before:-left-3 [@media(pointer:coarse)]:before:right-0 [@media(pointer:coarse)]:before:content-['']",
  composerInteractiveTransitionClassName
)

const composerSplitSendMenuButtonClassName = cn(
  "relative h-8 w-8 rounded-l-none rounded-r-md border-0 bg-transparent bg-clip-border text-primary-foreground after:pointer-events-none after:absolute after:inset-y-1 after:left-0 after:w-px after:bg-primary-foreground/20 after:content-[''] hover:bg-primary-foreground/10 hover:text-primary-foreground active:translate-y-px aria-expanded:bg-primary-foreground/10 aria-expanded:text-primary-foreground focus-visible:keyboard-focus motion-reduce:active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-100 disabled:hover:bg-transparent [@media(pointer:coarse)]:before:absolute [@media(pointer:coarse)]:before:-inset-y-1.5 [@media(pointer:coarse)]:before:left-0 [@media(pointer:coarse)]:before:-right-3 [@media(pointer:coarse)]:before:content-['']",
  composerInteractiveTransitionClassName
)

const composerCancelButtonClassName = cn(
  'flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-bg-200 text-text-000 hover:bg-bg-300 focus-visible:keyboard-focus',
  composerInteractiveTransitionClassName
)
const composerContentClassName = 'mx-auto w-full max-w-4xl'
const attachmentChipClassName =
  'flex h-9 min-w-0 max-w-[220px] items-center gap-2 rounded-lg border border-border-200 bg-bg-200 px-2 text-text-000'
const attachmentRemoveButtonClassName = cn(
  "relative flex size-6 shrink-0 items-center justify-center rounded-md text-text-300 hover:bg-bg-300 hover:text-text-000 active:translate-y-px focus-visible:keyboard-focus motion-reduce:active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-50 [@media(pointer:coarse)]:before:absolute [@media(pointer:coarse)]:before:-inset-2 [@media(pointer:coarse)]:before:content-['']",
  composerInteractiveTransitionClassName
)
/* Hallmark · pre-emit critique: P5 H5 E5 S5 R5 V4
 * component: reversible paste attachment + inline locator · genre: modern-minimal · theme: existing
 * states: default · hover · focus · active · disabled · loading · error · success
 * slop: pass (1–58) · contrast: inherited semantic tokens · mobile: pass (34, 49–57)
 */
const pastedTextRestoreButtonClassName = cn(
  'flex h-full min-w-0 flex-1 flex-col justify-center rounded-md text-left hover:text-text-100 active:translate-y-px focus-visible:keyboard-focus motion-reduce:active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-50',
  composerInteractiveTransitionClassName
)
// Read from two places (pointer-fine tooltip and coarse-pointer hint), so it takes t rather than
// holding a formatted English string that would reach the screen untranslated.
const attachmentLimitsText = (t: TFunction): string =>
  t('Any file type · {{size}} per file. Large files are linked, not embedded.', {
    size: formatUploadSizeLimit(MAX_UPLOAD_FILE_BYTES)
  })

const ResizableElicitationComposer = ({ children }: React.PropsWithChildren): React.JSX.Element => {
  const { t } = useTranslation()
  return (
    <ResizableBottomPanel
      ariaLabel={t('Resize question panel')}
      testId="elicitation-composer"
      scrollTestId="elicitation-composer-scroll"
      constrainGrowthToOverflow
      minimumContentSelector='[data-elicitation-option-row="true"]'
      minimumContentIndex={1}
    >
      {children}
    </ResizableBottomPanel>
  )
}

const ResizablePermissionComposer = ({ children }: React.PropsWithChildren): React.JSX.Element => {
  const { t } = useTranslation()
  return (
    <ResizableBottomPanel
      ariaLabel={t('Resize permission panel')}
      testId="permission-composer"
      scrollTestId="permission-composer-scroll"
      constrainGrowthToOverflow
    >
      {children}
    </ResizableBottomPanel>
  )
}

const ResizableCredentialComposer = ({ children }: React.PropsWithChildren): React.JSX.Element => {
  const { t } = useTranslation()
  return (
    <ResizableBottomPanel
      ariaLabel={t('Resize credential panel')}
      testId="credential-composer"
      scrollTestId="credential-composer-scroll"
      constrainGrowthToOverflow
    >
      {children}
    </ResizableBottomPanel>
  )
}

const ResizablePlanComposer = ({
  children
}: {
  children: (expanded: boolean) => React.ReactNode
}): React.JSX.Element => {
  const { t } = useTranslation()
  const [expanded, setExpanded] = useState(true)
  return (
    <ResizableBottomPanel
      ariaLabel={t('Resize Plan panel')}
      testId="plan-composer"
      scrollTestId="plan-composer-scroll"
      constrainGrowthToOverflow
      collapsed={!expanded}
      collapseControl={{
        label: expanded ? t('Collapse Plan') : t('Expand Plan'),
        onToggle: () => setExpanded((value) => !value)
      }}
    >
      {children(expanded)}
    </ResizableBottomPanel>
  )
}

// Formats the compact size label shown under each composer attachment chip.
const formatAttachmentSize = (size: number): string => {
  if (size < 1024) return `${size} B`

  const kilobytes = size / 1024

  if (kilobytes < 1024) return `${Math.round(kilobytes)} KB`

  const megabytes = kilobytes / 1024
  if (megabytes < 1024) return `${Math.round(megabytes)} MB`

  return `${(megabytes / 1024).toFixed(1)} GB`
}

type ConversationPanelView = {
  activeSession: ChatSession | undefined
  projectId?: string
  projectName?: string
  composerFocusKey?: string
  canEditDraft: boolean
  nativeSendWaitGuidance?: NativeSendWaitGuidance
  persistenceBlocked?: boolean
  // False while the durable run exists but the provider has not admitted the prompt interaction yet.
  runtimePromptInFlight?: boolean
  actionError: string | null
  actionErrorDetail?: string | null
  sideChatDisabledReason?: string
  sessionImport?: { projectId: string; projectName?: string; canImport: boolean }
}

type ConversationPanelSpecialist = {
  view: {
    specialist: WorkspaceSessionController['view']['specialist']
  }
  actions: Pick<
    WorkspaceSessionController['actions'],
    'selectSpecialist' | 'retrySpecialistSelection' | 'chooseOtherSpecialist' | 'useMainAgent'
  >
}

type ConversationPanelLayout = {
  isPreviewPanelCollapsed: boolean
  togglePreviewPanel: () => void
  openSidebar: () => void
  onOpenLibraryMention?: (scope: { collectionId?: string; collectionName?: string }) => void
}

type ConversationPanelPermissions = {
  requests: AcpPermissionRequest[]
  credentialRequests: ConnectorCredentialRequest[]
  permissionProfile: PermissionProfileId
  permissionProfileState: SessionPermissionProfileState | undefined
  permissionGrants: AcpPermissionGrant[]
  canChangePermissionProfile: boolean
  respond: (requestId: string, optionId?: string) => Promise<void>
  changeProfile: (profile: PermissionProfileId) => void
  revokeGrant: (categoryKey: string) => void
  clearGrants: () => void
}

type ConversationPanelElicitation = {
  requests: PendingElicitationRequest[]
  respond: (response: ElicitationResponse) => Promise<void>
}

type ConversationPanelAgentControls = {
  canChange: boolean
  canChangeAutoReview: boolean
  canChangeMemory: boolean
  canChangeSpecialist: boolean
  modelConfiguration?: SessionAgentConfiguration
  modelUnavailable?: boolean
  changeModelConfiguration?: (configuration: SessionAgentConfiguration) => void
  autoReviewEnabled: boolean
  memoryEnabled?: boolean
  delegationEnabled?: boolean
  delegationPending?: boolean
  delegationHasLiveAttempts?: boolean
  canChangeDelegation?: boolean
  delegationDisabledReason?: string
  memoryDisabledReason?: string
  enabledComputeHosts: string[]
  selectedComputeHosts?: string[]
  toggleAutoReview: (enabled: boolean) => void
  toggleMemory?: (enabled: boolean) => void
  toggleDelegation?: (enabled: boolean) => void | Promise<void>
  setComputeHostEnabled?: (providerId: string, enabled: boolean) => void
  setComputeHostSelected?: (providerId: string, selected: boolean) => void
}

type ConversationPanelContextWindow = {
  usage: AcpContextUsage | undefined
  canCompact: boolean
  compactDisabledReason: string
  compact: () => void
}

type ConversationPanelReview = {
  disabled: boolean
  running: boolean
  request: () => void
}

type ConversationPanelSaveAsSkill = {
  disabled: boolean
  disabledReason?: string
  running: boolean
  request: () => void
}

type ConversationPanelWslSetup = {
  start: () => Promise<boolean>
}

type ConversationPanelWorkflows = {
  artifactFinalization: {
    running: boolean
    retryingPromptMessageId?: string
    request: (sessionId: string, promptMessageId: string) => void
  }
  review: ConversationPanelReview
  saveAsSkill: ConversationPanelSaveAsSkill
  wslSetup: ConversationPanelWslSetup
}

type ConversationPanelSessionTools = {
  menuBindings?: React.ComponentProps<typeof SessionHeaderMenu>['bindings']
  exportDiagnostics?: (session: ChatSession) => void
  togglePin?: (session: ChatSession) => void
  editSession?: (session: ChatSession) => void
  notebookReference: NotebookSessionReference | undefined
  openNotebook: (notebook: NotebookSessionReference, runId?: string) => void
  openJobs: (sessionId: string) => void
  openJob?: (job: JobSummary) => void
  openSession?: (sessionId: string) => void
}

type ConversationPanelSubagents = {
  unavailable?: DelegatedWorkUnavailableReason
  stop: () => void | Promise<void>
}

type ConversationPanelProps = {
  view: ConversationPanelView
  composer: Pick<WorkspaceComposerController, 'view' | 'actions'>
  conversation: WorkspaceConversationController
  sideChat: SideChatController
  specialist: ConversationPanelSpecialist
  layout: ConversationPanelLayout
  permissions: ConversationPanelPermissions
  elicitation: ConversationPanelElicitation
  agentControls: ConversationPanelAgentControls
  contextWindow: ConversationPanelContextWindow
  workflows: ConversationPanelWorkflows
  sessionTools: ConversationPanelSessionTools
  subagents: ConversationPanelSubagents
  submissions: ConversationSubmissions
}

const renderConversationError = (
  children: React.ReactNode,
  onDismiss: () => void,
  dismissLabel: string
): React.JSX.Element => (
  <div className="relative mb-2 flex flex-col gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12px] leading-5 text-red-700 dark:border-red-800/50 dark:bg-red-950/20 dark:text-red-300">
    <button
      type="button"
      onClick={onDismiss}
      aria-label={dismissLabel}
      className="absolute right-1.5 top-1.5 flex size-6 items-center justify-center rounded hover:bg-red-100 focus-visible:keyboard-focus dark:hover:bg-red-900/40"
    >
      <X className="size-3.5" strokeWidth={2.2} aria-hidden="true" />
    </button>
    {children}
  </div>
)

const DismissibleConversationError = ({
  children
}: {
  children: (onDismiss: () => void) => React.ReactNode
}): React.JSX.Element | null => {
  const [dismissed, setDismissed] = useState(false)
  if (dismissed) return null
  const onDismiss = (): void => setDismissed(true)
  return <>{children(onDismiss)}</>
}

// Middle chat surface owns the visible conversation and local message composer UI.
const emptyGoalDraft = (): GoalDraft => ({ objective: '', successCriteria: '', constraints: '' })

const goalDraftFromGoal = (goal: SessionGoal | undefined): GoalDraft => ({
  objective: goal?.objective ?? '',
  successCriteria: goal?.successCriteria ?? '',
  constraints: goal?.constraints ?? ''
})

const ConversationPanel = ({
  view,
  composer,
  conversation,
  sideChat: sideChatController,
  specialist,
  layout,
  permissions,
  elicitation,
  agentControls,
  contextWindow,
  workflows,
  sessionTools,
  subagents,
  submissions
}: ConversationPanelProps): React.JSX.Element => {
  const { t } = useTranslation()
  const { total: bookmarkCount, loadError: bookmarkLoadError } = useBookmarks()
  const {
    activeSession,
    projectName,
    composerFocusKey,
    canEditDraft,
    nativeSendWaitGuidance,
    persistenceBlocked,
    actionError,
    actionErrorDetail,
    sideChatDisabledReason,
    sessionImport
  } = view
  const [goalPanelOpen, setGoalPanelOpen] = useState(false)
  // A new research page has no session yet. Keep the goal on this page so closing the panel does not
  // silently discard it, and hand it to the first message that creates the session.
  const [pendingGoal, setPendingGoal] = useState<SessionGoal | undefined>(() =>
    activeSession ? undefined : composer.view.goal
  )
  const activeSessionId = activeSession?.id
  const sendStorageSlow = useWorkspaceSendStorageSlow(activeSessionId)
  const activeSessionGoal = activeSession?.goal
  const activeGoal = activeSessionGoal ?? pendingGoal
  // Radix closes an uncontrolled menu after onSelect unless the item prevents it. Goal mode needs
  // that prevention so opening the panel does not steal focus back to the trigger, which leaves the
  // menu overlay on top of the panel. Track the menu explicitly and dismiss it with the panel.
  const [composerMenuOpen, setComposerMenuOpen] = useState(false)
  const [goalDraft, setGoalDraft] = useState<GoalDraft>(() =>
    goalDraftFromGoal(activeSession?.goal)
  )
  const { config: publicConfig } = useSomaPublicConfig()
  const goalModeEnabled = isSomaGoalModeEnabled(publicConfig)
  const goalSessionIdRef = useRef<string | undefined>(activeSessionId)
  useEffect(() => {
    if (goalSessionIdRef.current === activeSessionId) return
    goalSessionIdRef.current = activeSessionId
    setGoalPanelOpen(false)
    setPendingGoal(activeSessionId ? undefined : composer.view.goal)
    setGoalDraft(goalDraftFromGoal(activeSessionGoal))
  }, [activeSessionId, activeSessionGoal, composer.view.goal])
  const goalMode = goalModeEnabled && (goalPanelOpen || activeGoal?.status === 'active')
  const sourceSession = useSessionStore((state) =>
    state.sessions.find((session) => session.id === activeSession?.branchSource?.sessionId)
  )
  const sourceSessionNumber = sourceSession?.number
  const hasBookmarkEntry = Boolean(activeSession && (bookmarkCount > 0 || bookmarkLoadError))
  const {
    view: {
      doc: draftDoc,
      annotations,
      attachments,
      transfers: attachmentTransfers,
      error: composerError,
      errorDetail: composerErrorDetail,
      historyStatus,
      isHistoryBrowsing,
      isUploading: isUploadingAttachments,
      isWslSetupDraft,
      caretRequest,
      readingContext: pdfContext
    },
    actions: {
      discardWslSetupDraft,
      changeDoc: onDraftDocChange,
      addAnnotation: onAddAnnotation,
      updateAnnotationNote: onUpdateAnnotationNote,
      removeAnnotation: onRemoveAnnotation,
      navigateHistory: onNavigateHistory,
      stageFiles: onStageAttachmentFiles,
      stagePastedText: onStagePastedText,
      cancelTransfer: onCancelAttachmentTransfer,
      retryTransfer: onRetryAttachmentTransfer,
      removeAttachment: onRemoveAttachment,
      restorePastedText: onRestorePastedText,
      undo: onUndo,
      redo: onRedo,
      setError: onSetComposerError,
      linkReadingContext,
      openReadingContext,
      unlinkReadingContext,
      dismissAutomaticReading
    }
  } = composer
  const [previewingProjectResources, setPreviewingProjectResources] = useState(false)
  const [resourceLockPreview, setResourceLockPreview] = useState<RefreshProjectResourceLockResult>()
  const resourceLockProjectId = activeSession?.projectId ?? view.projectId
  const projectResourceLockMessage = [composerError, actionError].find((message) =>
    isProjectResourceLockMessage(message)
  )
  const previewProjectResources = async (): Promise<void> => {
    const projectId = resourceLockProjectId
    if (!projectId || previewingProjectResources) return
    setPreviewingProjectResources(true)
    try {
      const preview = await window.api.projects.refreshResourceLock({
        id: projectId,
        mode: 'preview'
      })
      setResourceLockPreview(preview)
    } catch (error) {
      onSetComposerError(userFacingErrorMessage(error))
    } finally {
      setPreviewingProjectResources(false)
    }
  }
  // Stable identities across re-renders: the transcript memo compares these callbacks, so an
  // inline closure would re-render every message on each composer state change.
  const annotationSourceId = `main:${activeSession?.projectId}:${activeSession?.id}:${composerFocusKey ?? 'composer'}`
  const annotationDrop = useAnnotationDrop({
    targetId: annotationSourceId,
    projectId: activeSession?.projectId ?? '',
    parentSessionId: activeSession?.id ?? '',
    disabled: !canEditDraft || !activeSession,
    receive: ({ annotation }) => !onAddAnnotation(annotation)
  })
  // Dropping a file card from the project Files view mentions it in this composer: the drop only
  // resolves the head Version and hands the reference to the same store request the `@` popup and
  // Global Search use, so the chip and its guards stay identical across entry points.
  const fileMentionDrop = useProjectFileMentionDrop({
    disabled:
      !canEditDraft ||
      !activeSession ||
      typeof window.api?.managedFileVersions?.inspect !== 'function',
    receive: async ({ projectId, file }) => {
      const navigation = useNavigationStore.getState()
      const availability = navigation.artifactMentionAvailability
      if (
        navigation.activeProjectId !== projectId ||
        availability?.projectId !== projectId ||
        !availability.canMention
      )
        return false
      return (await mentionProjectFile(file)) === 'mentioned'
    }
  })
  const handleAddTranscriptAnnotation = useCallback(
    (annotation: TextAnnotation): AnnotationValidationError | undefined => {
      const error = onAddAnnotation(annotation)
      if (!error) onSetComposerError(null)
      return error
    },
    [onAddAnnotation, onSetComposerError]
  )
  const handleTranscriptAnnotationError = useCallback(
    (error: AnnotationValidationError): void => {
      onSetComposerError(annotationValidationMessage(error, t))
    },
    [onSetComposerError, t]
  )
  const handleUpdateTranscriptAnnotation = useCallback(
    (id: string, note: string): AnnotationValidationError | undefined => {
      const error = onUpdateAnnotationNote(id, note)
      if (!error) onSetComposerError(null)
      return error
    },
    [onSetComposerError, onUpdateAnnotationNote]
  )
  const onValidatedDraftDocChange = (
    nextDoc: Parameters<typeof onDraftDocChange>[0],
    caret?: Parameters<typeof onDraftDocChange>[1]
  ): void => {
    if (caret) onDraftDocChange(nextDoc, caret)
    else onDraftDocChange(nextDoc)
    const validation = validateAnnotations(annotations, docToText(nextDoc))
    onSetComposerError(validation ? annotationValidationMessage(validation, t) : null)
  }
  const insertResearchContext = (source: ResearchSourceReference): void => {
    onValidatedDraftDocChange(
      appendComposerDoc(draftDoc, {
        nodes: [source, { type: 'text', text: ' ' }]
      })
    )
    requestComposerFocus()
  }
  const {
    availability: {
      submit: canSendMessage,
      submitMode,
      revise: canEditMessage,
      resume: canResumeSession,
      branch: canBranchInNewSession,
      planResponse: canRespondToPlan
    },
    actions: {
      submit: { draft: submitDraftUnlocked, restoredPlan: onRespondToRestoredPlan },
      revise: onSendEditedMessage,
      branch: onBranchFromAgentMessage,
      sideChat: { start: onStartSideChat },
      reportSessionSizeLimit: onSessionSizeLimit,
      resume: onResumeSession,
      cancel: onCancelRun
    },
    queue: messageQueue,
    optimisticMessage
  } = conversation
  const {
    phase: accountPhase,
    status: accountStatus,
    ensureAuthenticated,
    openAccount
  } = useSomaAccountGate()
  const accountId = accountStatus?.account?.id ?? 'local'
  const activeProvider = useSettingsStore((state) =>
    state.providers.find((provider) => provider.id === state.activeProviderId)
  )
  const accountRequired =
    accountPhase !== 'authenticated' && providerRequiresSomaAccount(activeProvider)
  const submitAfterAuthentication = (intent: Parameters<typeof submitDraftUnlocked>[0]): void => {
    ensureAuthenticated(() => {
      void ensureSomaManagedModelProvider()
        .then(() => submitDraftUnlocked(intent))
        .catch((error: unknown) => {
          // Sign-in succeeded but the managed model could not be prepared. Keep the draft and show
          // the actionable failure instead of leaving the send button apparently unresponsive.
          composer.actions.setError(
            error instanceof Error ? error.message : t('Could not start the research task.')
          )
        })
    })
  }
  const submitDraft = (intent: Parameters<typeof submitDraftUnlocked>[0]): void => {
    if (accountRequired) {
      submitAfterAuthentication(intent)
      return
    }
    submitDraftUnlocked(intent)
  }
  const { retryHydration: onRetrySideChatHydration } = sideChatController

  const {
    isPreviewPanelCollapsed,
    togglePreviewPanel: onTogglePreviewPanel,
    openSidebar: onOpenSidebar
  } = layout
  const {
    requests: pendingPermissions,
    permissionProfile,
    permissionProfileState,
    permissionGrants,
    canChangePermissionProfile,
    respond: onRespondToPermission,
    changeProfile: onPermissionProfileChange,
    revokeGrant: onRevokePermissionGrant,
    clearGrants: onClearPermissionGrants
  } = permissions
  const { requests: pendingElicitations, respond: onRespondToElicitation } = elicitation
  const {
    canChange: canChangeAgentControls,
    canChangeAutoReview,
    canChangeMemory,
    canChangeSpecialist,
    modelConfiguration,
    modelUnavailable = false,
    changeModelConfiguration = () => undefined,
    autoReviewEnabled,
    memoryEnabled = true,
    delegationEnabled = true,
    delegationPending = false,
    delegationHasLiveAttempts = false,
    canChangeDelegation = false,
    delegationDisabledReason,
    memoryDisabledReason,
    enabledComputeHosts,
    selectedComputeHosts = [],
    toggleAutoReview: onAutoReviewToggle,
    toggleMemory: onMemoryToggle = () => undefined,
    toggleDelegation: onDelegationToggle = () => undefined,
    setComputeHostEnabled: onComputeHostEnabledChange = () => undefined,
    setComputeHostSelected: onComputeHostSelectedChange = () => undefined
  } = agentControls
  const {
    usage: contextUsage,
    canCompact: canCompactContext,
    compactDisabledReason: compactContextDisabledReason,
    compact: onCompactContext
  } = contextWindow
  const { review, saveAsSkill } = workflows
  const {
    disabled: isRequestReviewDisabled,
    running: isReviewing,
    request: onRequestReview
  } = review
  const {
    disabled: isSaveAsSkillDisabledFromParent,
    disabledReason: saveAsSkillDisabledReasonFromParent,
    running: isSavingAsSkill,
    request: onSaveAsSkill
  } = saveAsSkill
  const {
    notebookReference,
    openNotebook: onOpenNotebook,
    openJobs: onOpenJobList,
    openJob: onOpenJob
  } = sessionTools
  const { unavailable: subagentUnavailable, stop: onStopSubagents } = subagents
  const specialistId = activeSession
    ? specialist.view.specialist.barrierInFlight
      ? (specialist.view.specialist.historyId ?? activeSession.specialistId)
      : activeSession.specialistId
    : specialist.view.specialist.newConversationId
  const specialistUnavailable = specialist.view.specialist.unavailable
  const specialistHasPendingSwitch = specialist.view.specialist.hasPendingSwitch
  const reconfigureError = specialist.view.specialist.reconfigureError
  const onSpecialistChange = specialist.actions.selectSpecialist
  const onReconfigureChooseOther = specialist.actions.chooseOtherSpecialist
  const onReconfigureUseNone = specialist.actions.useMainAgent
  const onSendMessage = (forcedSkillIds: string[], goal?: SessionGoal): void =>
    submitDraft({ forcedSkillIds, goal })
  const onPlanFirst = (forcedSkillIds: string[], goal?: SessionGoal): void =>
    submitDraft({ forcedSkillIds, goal, mode: 'plan-first' })
  const onBranchInNewSession = activeSession
    ? (forcedSkillIds: string[]): void => submitDraft({ forcedSkillIds, mode: 'branch' })
    : undefined
  const onReconfigureRetry = (): void => {
    if (specialist.actions.retrySpecialistSelection()) return
    submitDraft({ forcedSkillIds: docToSkillIds(draftDoc), mode: 'retry-reconfigure' })
  }

  const specialistItems = useSpecialistStore((state) => state.items)
  const catalogSkillsRaw = useSettingsStore((state) => state.skills)
  const catalogSkills = useMemo(
    () => collapseSomaInstalledSkillDuplicates(catalogSkillsRaw),
    [catalogSkillsRaw]
  )
  const catalogConnectors = useSettingsStore((state) => state.connectors)
  const settingsLoaded = useSettingsStore((state) => state.isLoaded)
  const openSettings = useSettingsStore((state) => state.openSettings)
  const openSettingsToPanel = useSettingsStore((state) => state.openSettingsToPanel)
  const appVersion = useUpdateStore((state) => state.appInfo?.version)
  const [messageQueueExpanded, setMessageQueueExpanded] = useState(false)
  const setElicitationEditDraft = useSessionStore((state) => state.setElicitationEditDraft)
  const setElicitationDraftAnswers = useSessionStore((state) => state.setElicitationDraftAnswers)
  const isNewConversation = !activeSession && !optimisticMessage
  const composerDockRef = useRef<HTMLDivElement>(null)
  // Recovery notices are viewport-fixed. Publish the visible composer dock's height so they stop
  // above it instead of covering the editor on a short window or a multi-line draft.
  useLayoutEffect(() => {
    const dock = composerDockRef.current
    const root = document.documentElement
    if (!dock || isNewConversation) {
      root.style.removeProperty('--soma-bottom-notice-offset')
      return
    }
    const update = (): void => {
      const height = Math.ceil(dock.getBoundingClientRect().height)
      root.style.setProperty('--soma-bottom-notice-offset', `${Math.max(height, 0)}px`)
    }
    update()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update)
      return () => {
        window.removeEventListener('resize', update)
        root.style.removeProperty('--soma-bottom-notice-offset')
      }
    }
    const observer = new ResizeObserver(update)
    observer.observe(dock)
    window.addEventListener('resize', update)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', update)
      root.style.removeProperty('--soma-bottom-notice-offset')
    }
  }, [isNewConversation])
  useEffect(() => {
    const intent = peekSomaGlobalSkillDraft()
    if (!intent) return
    const navigation = useNavigationStore.getState()
    if (
      activeSession ||
      !canEditDraft ||
      !navigation.isSomaGlobalResearchDraft ||
      navigation.activeProjectId
    ) {
      return
    }
    const consumed = consumeSomaGlobalSkillDraft(intent.requestId)
    if (!consumed) return
    if (consumed.specialistId) onSpecialistChange(consumed.specialistId)
    const text = consumed.leadText?.trim()
    const addition: ComposerDoc = {
      nodes: [
        ...(text
          ? ([
              { type: 'text', text },
              { type: 'text', text: ' ' }
            ] as const)
          : []),
        ...(consumed.skillId && consumed.skillName
          ? ([{ type: 'skill', id: consumed.skillId, name: consumed.skillName }] as const)
          : []),
        ...(consumed.source ? ([consumed.source] as const) : []),
        { type: 'text', text: ' ' }
      ]
    }
    onDraftDocChange(appendComposerDoc(draftDoc, addition))
  }, [activeSession, canEditDraft, draftDoc, onDraftDocChange, onSpecialistChange])
  useEffect(() => {
    if (!isNewConversation) return
    // The start surface has no transcript scroller to own the native find handshake.
    const stopShow = window.api?.window?.onShowWindowFind?.(() => {
      window.api?.window?.announceWindowFindContentReady?.()
    })
    const stopReady = window.api?.window?.announceWindowFindReady?.()
    return () => {
      stopShow?.()
      stopReady?.()
    }
  }, [isNewConversation])
  const composerFormRef = useRef<HTMLFormElement>(null)
  const startComposerTopRef = useRef<number | null>(null)
  useLayoutEffect(() => {
    const form = composerFormRef.current
    if (!form) return
    if (isNewConversation) {
      const measure = (): void => {
        startComposerTopRef.current = form.getBoundingClientRect().top
      }
      measure()
      const observer = new ResizeObserver(measure)
      observer.observe(form)
      window.addEventListener('resize', measure)
      return () => {
        observer.disconnect()
        window.removeEventListener('resize', measure)
      }
    }
    const previousTop = startComposerTopRef.current
    startComposerTopRef.current = null
    if (previousTop === null || window.matchMedia('(prefers-reduced-motion: reduce)').matches)
      return
    const animation = form.animate?.(
      [
        { transform: `translateY(${previousTop - form.getBoundingClientRect().top}px)` },
        { transform: 'translateY(0)' }
      ],
      { duration: 200, easing: 'ease-out' }
    )
    return () => animation?.cancel()
  }, [isNewConversation])
  const activeStartRecommendationRef = useRef<{ prompt: string } | undefined>(undefined)
  const startResearchRecommendation = (
    recommendation: ResearchStartRecommendation,
    prompt: string
  ): void => {
    if (!canEditDraft) return
    // A starter is an expert-led entry point: bind the Expert and stage the question. Skill
    // installation remains an explicit capability decision, never a side effect of a click.
    onSpecialistChange(recommendation.specialistId)
    const next: ComposerDoc = { nodes: [{ type: 'text', text: prompt }] }
    const active = activeStartRecommendationRef.current
    const stillOwned = active !== undefined && docToText(draftDoc).trim() === active.prompt.trim()
    const nextDoc =
      stillOwned || draftDoc.nodes.length === 0
        ? next
        : appendComposerDoc(draftDoc, {
            nodes: [{ type: 'text', text: '\n\n' + prompt }]
          })
    onValidatedDraftDocChange(nextDoc)
    activeStartRecommendationRef.current = { prompt }
    window.dispatchEvent(new CustomEvent(FOCUS_COMPOSER_EVENT))
  }
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const composerPlusTriggerRef = useRef<HTMLButtonElement | null>(null)
  const globalSearchShortcut = window.api?.platform === 'darwin' ? '⌘K' : 'Ctrl+K'
  // The workspace retains pending Resume state while this panel remounts for another session.
  const isResuming = Boolean(
    activeSession && submissions.resumePendingSessionIds.has(activeSession.id)
  )
  const [isContextWindowOpen, setIsContextWindowOpen] = useState(false)
  const [composerRestoreFocusRequest, setComposerRestoreFocusRequest] = useState<number>()
  const [agentControlsOpenRequest, setAgentControlsOpenRequest] = useState(0)
  const [skillPickerRequest, setSkillPickerRequest] = useState<number>()
  const [connectorPickerOpen, setConnectorPickerOpen] = useState(false)
  const [connectorPickerQuery, setConnectorPickerQuery] = useState('')
  const databasePickerTriggerRef = useRef<HTMLButtonElement | null>(null)
  const suppressComposerMenuFocusReturnRef = useRef(false)
  // Preview surfaces (PDF "Read with agent" entries) ask the composer to take focus through a
  // window event; route it into the editor's existing restore-focus counter.
  useEffect(() => {
    const focusComposer = (): void =>
      setComposerRestoreFocusRequest((request) => (request ?? 0) + 1)
    window.addEventListener(FOCUS_COMPOSER_EVENT, focusComposer)
    return () => window.removeEventListener(FOCUS_COMPOSER_EVENT, focusComposer)
  }, [])

  // One click prepares a complete support email. The mail client is the final consent boundary, so
  // nothing is uploaded silently and the runtime log never leaves this device automatically.
  const reportError = useCallback(
    (error: string): void => {
      const settings = useSettingsStore.getState()
      const resolved = resolveSessionSubject(
        {
          agentFrameworkId: activeSession?.agentFrameworkId,
          agentBackendId: activeSession?.agentBackendId,
          model: activeSession?.agentModel
        },
        settings.providers,
        settings.agentFrameworks
      )
      const href = buildErrorReportMailto(
        {
          error,
          appVersion,
          platform: window.api?.platform,
          frameworkName: resolved.frameworkName,
          providerName: resolved.providerName,
          model: resolved.model,
          runtimeVersions: window.api?.getRuntimeVersions?.()
        },
        APP.links.supportEmail
      )
      window.open(href, '_blank', 'noopener,noreferrer')
    },
    [
      activeSession?.agentBackendId,
      activeSession?.agentFrameworkId,
      activeSession?.agentModel,
      appVersion
    ]
  )

  const activeStopSubmission = activeSession
    ? submissions.stopBySessionId.get(activeSession.id)
    : undefined
  const isStopping = activeStopSubmission?.pending === true
  const stopError = activeStopSubmission?.error

  const handleStop = (): void => submissions.submitStop(activeSession?.id, onCancelRun)

  const handleStopSubagents = (): void => submissions.submitStop(activeSession?.id, onStopSubagents)

  // Unconditional hook: one shared data source for the background-task strip chip and
  // the expandable ledger. Compute Jobs stay observable before the Notebook exists.
  const backgroundTasks = useSessionBackgroundTasks(
    activeSession?.id,
    activeSession?.projectId,
    notebookReference
  )
  const backgroundTasksVisible =
    activeSession !== undefined &&
    (backgroundTasks.summary.activeCount > 0 || backgroundTasks.summary.totalTasks > 0)
  const [backgroundTasksExpanded, setBackgroundTasksExpanded] = useState(false)
  const isImported = Boolean(activeSession?.packageOrigin)
  const pendingInteractionFactsBySession = useSessionPendingInteractions()
  const pendingInteractionFacts =
    activeSession && !isImported
      ? pendingInteractionFactsBySession.get(activeSession.id)
      : undefined
  const activeBranchPlan = selectActiveBranchPlan(activeSession)
  const subagentSummary = projectSessionSubagents(activeSession, pendingPermissions)
  const hasSubagents = subagentSummary.children.length > 0
  const hasRunningSubagents = subagentSummary.runningCount > 0
  const isSaveAsSkillDisabled = isSaveAsSkillDisabledFromParent || hasRunningSubagents
  const saveAsSkillDisabledReason = hasRunningSubagents
    ? t('Wait for all subagents to finish.')
    : saveAsSkillDisabledReasonFromParent
  const effectiveCanSend =
    canSendMessage && !pendingInteractionFacts?.rootPermissionPending && !isStopping && !isResuming
  const activePendingPlan = activeBranchPlan?.approval === 'pending' ? activeBranchPlan : undefined
  // Keep the mounted editor stable across receipts and run completion. Only a
  // different Plan or an explicit review request owns a fresh draft/collapse state.
  const activePendingPlanKey = activePendingPlan
    ? JSON.stringify([
        activeSession?.id,
        activePendingPlan.artifactVersionId,
        activePendingPlan.reviewRequestId
      ])
    : undefined
  // A completed Agent attempt may leave a previously answered Plan pending. Allow
  // that review again without remounting an editor the user is still working in.
  const activePlanReviewKey = activePendingPlanKey
    ? JSON.stringify([
        activePendingPlanKey,
        activeSession?.runtimeTranscriptLastRun?.promptMessageId,
        activeSession?.runtimeTranscriptLastRun?.startedAt
      ])
    : undefined
  const currentPlanReviewRef = useRef({
    planKey: activePendingPlanKey,
    reviewKey: activePlanReviewKey
  })
  useLayoutEffect(() => {
    currentPlanReviewRef.current = {
      planKey: activePendingPlanKey,
      reviewKey: activePlanReviewKey
    }
  }, [activePendingPlanKey, activePlanReviewKey])
  const [resolvedPlanKey, setResolvedPlanKey] = useState<string>()
  const resolvePendingPlan = (): void => {
    const current = currentPlanReviewRef.current
    // Async submission may span run completion. Resolve the current review of
    // this editor, but never dismiss a replacement Plan or explicit new request.
    if (current.planKey === activePendingPlanKey) setResolvedPlanKey(current.reviewKey)
  }
  const pendingPlan =
    activePlanReviewKey &&
    resolvedPlanKey !== activePlanReviewKey &&
    activeSession?.status === 'waiting-plan-approval'
      ? activePendingPlan
      : undefined
  const resolveRunError = useCallback(
    (error: string | undefined): string => {
      const somaFailure = classifySomaRunFailure(error)
      if (somaFailure === 'insufficient-balance') {
        return t(
          'This run has stopped and queued messages are paused. After topping up, resend your message to continue.'
        )
      }
      if (somaFailure === 'gateway-connection-failed') {
        return t(
          'Could not connect to the Soma model service. Check your network or proxy settings, then try again.'
        )
      }
      if (somaFailure === 'model-provider-connection-failed') {
        return t(
          'Could not connect to the model provider. Check your network, proxy, or model settings, then try again.'
        )
      }
      if (somaFailure === 'model-request-failed') {
        return t('The model request failed. Try again.')
      }
      if (somaFailure === 'mcp-startup-timeout') {
        return t(MCP_SERVER_STARTUP_TIMEOUT_MESSAGE)
      }
      if (typeof somaFailure === 'object' && somaFailure?.kind === 'gateway-unavailable') {
        return t(
          'The Soma hosted model service is temporarily unavailable (HTTP {{status}}). Please try again in a moment.',
          { status: somaFailure.status }
        )
      }
      if (typeof somaFailure === 'object' && somaFailure?.kind === 'model-provider-unavailable') {
        return somaFailure.status
          ? t(
              'The model provider is temporarily unavailable (HTTP {{status}}). Please try again in a moment.',
              { status: somaFailure.status }
            )
          : t('The model provider is temporarily unavailable. Please try again in a moment.')
      }
      if (typeof somaFailure === 'object' && somaFailure?.kind === 'model-provider-rejected') {
        return t(
          'The model provider rejected the request (HTTP {{status}}). Check the model credentials or settings, then retry.',
          { status: somaFailure.status }
        )
      }
      if (typeof somaFailure === 'object' && somaFailure?.kind === 'request-too-large') {
        return somaFailure.status
          ? t(
              'The request is too large for the model provider (HTTP {{status}}). Start a new Session, or compact this one, then retry.',
              { status: somaFailure.status }
            )
          : t(
              'The request is too large for the model provider. Start a new Session, or compact this one, then retry.'
            )
      }
      const gatewayKey = somaGatewayErrorKey(error)
      if (gatewayKey) return t(gatewayKey)
      if (isMissingSessionErrorMessage(error)) return t(SESSION_UNAVAILABLE_MESSAGE)
      if (isWindowsProtectedRuntimeAclDenied(error)) {
        return t(
          'Soma could not start protected Notebook execution because Windows denied the folder-permission change for the runtime. Start Soma normally, then retry. If it still fails, open Network settings and prepare Notebook protection again.'
        )
      }
      if (isWindowsProtectedRuntimeFailure(error)) {
        return t(
          'The protected Notebook runtime cannot run in this Windows environment. Open Network settings to repair it, or remove Notebook protection to continue with standard execution.'
        )
      }
      const skillAdmissionFailure = localizeSkillAdmissionError(error, t)
      if (skillAdmissionFailure) return skillAdmissionFailure
      switch (error) {
        case PROJECT_RESOURCES_MISSING_MESSAGE:
        case PROJECT_RESOURCES_MISMATCH_MESSAGE:
        case OPERATION_FAILED_MESSAGE:
          return t(error)
        case 'This turn was interrupted. Resume to continue.':
          return t('This turn was interrupted. Resume to continue.')
        case 'ACP connection closed':
        case 'Connection lost — Resume to reconnect and continue.':
          return t('Connection lost — Resume to reconnect and continue.')
        case 'Session was interrupted before the app closed.':
          return t('Session was interrupted before the app closed.')
        default:
          return (
            (isClaudeCliCompatibilityError(error ?? '')
              ? t(
                  'The installed Claude Code CLI is incompatible or its version could not be verified. Update Claude Code to 2.1.118 or later, then re-detect it in Settings.'
                )
              : undefined) ??
            localizeImageAnnotationSourceError(error, t) ??
            localizeVisionRunFailure(error, t) ??
            (error?.trim()
              ? normalizeRunFailureError(error)
              : t('The run failed with no error message.'))
          )
      }
    },
    [t]
  )
  const latestTurnAnchor = activeSession ? latestOutcomePrompt(activeSession) : undefined
  const currentTurnOutcome = resolveCurrentTurnOutcomeItem(activeSession)
  const currentTurnError =
    currentTurnOutcome?.outcome.kind === 'failed' ? currentTurnOutcome.outcome.error : undefined
  const composerErrorDuplicatesTurn =
    currentTurnError !== undefined &&
    composerError !== undefined &&
    resolveRunError(composerError ?? undefined) === resolveRunError(currentTurnError)
  const actionErrorDuplicatesTurn =
    currentTurnError !== undefined &&
    actionError !== undefined &&
    resolveRunError(actionError ?? undefined) === resolveRunError(currentTurnError)
  const autoTopUpError = currentTurnError ?? composerError ?? actionError
  const autoTopUpTrackerRef = useRef<InsufficientBalanceTopUpTracker>({
    accountId,
    sessionId: activeSession?.id,
    handledPromptMessageId:
      isInsufficientBalanceRunFailure(autoTopUpError) &&
      currentTurnOutcome?.outcome.kind === 'failed'
        ? currentTurnOutcome.promptMessageId
        : undefined,
    handledError: isInsufficientBalanceRunFailure(autoTopUpError)
      ? autoTopUpError?.trim()
      : undefined
  })
  useEffect(() => {
    const transition = advanceInsufficientBalanceTopUp(autoTopUpTrackerRef.current, {
      accountId,
      sessionId: activeSession?.id,
      promptMessageId: currentTurnOutcome?.promptMessageId,
      outcome: currentTurnOutcome?.outcome,
      error: autoTopUpError
    })
    autoTopUpTrackerRef.current = transition.tracker
    if (transition.openTopUp && claimInsufficientBalanceTopUpPrompt(accountId)) {
      openAccount({ focus: 'topup' })
    }
  }, [
    accountId,
    activeSession?.id,
    autoTopUpError,
    currentTurnOutcome?.outcome,
    currentTurnOutcome?.promptMessageId,
    openAccount
  ])
  const preparationNoticeBaseline = activeSession && resolvePreparationNoticeBaseline(activeSession)
  const latestTurnIsUnadmittedPreparation = Boolean(
    latestTurnAnchor &&
    !latestTurnAnchor.turnOutcome &&
    activeSession?.promptPreparation?.promptMessageId === latestTurnAnchor.id
  )
  const hasCurrentTurnAnchor = Boolean(
    currentTurnOutcome || (latestTurnAnchor && !latestTurnIsUnadmittedPreparation)
  )
  const legacyDisplayState =
    latestTurnIsUnadmittedPreparation &&
    preparationNoticeBaseline &&
    !preparationNoticeBaseline.promptMessageId
      ? preparationNoticeBaseline.state
      : activeSession
  const sessionRecovery = resolveSessionRecoveryPresentation(activeSession)
  const showSessionRecovery = Boolean(sessionRecovery || isResuming)
  let recoveryMessage: string
  if (sessionRecovery?.error) {
    recoveryMessage = resolveRunError(sessionRecovery.error)
  } else if (sessionRecovery?.cause === 'cancelled') {
    recoveryMessage = t('This turn was interrupted. Resume to continue.')
  } else if (sessionRecovery?.cause === 'connection-lost') {
    recoveryMessage = t('Connection lost — Resume to reconnect and continue.')
  } else if (sessionRecovery?.cause === 'app-restart') {
    recoveryMessage = t('Session was interrupted before the app closed.')
  } else {
    recoveryMessage = t('This session was interrupted.')
  }
  const resolvedRunError = resolveRunError(legacyDisplayState?.error)
  // Anchorless legacy diagnostics remain readable. A hidden or historical turn is still an anchor,
  // so neither its failure nor the live terminal-write exception returns to the composer. A newly
  // saved preparation is not an anchor yet and cannot displace anchorless attachment recovery.
  const showLegacyRunError = legacyDisplayState?.status === 'error' && !hasCurrentTurnAnchor
  const operationDiagnostic = useWorkspaceOperationErrors((state) =>
    activeSession ? state.diagnostics[activeSession.id] : undefined
  )
  const resumeDiagnostic =
    operationDiagnostic?.message === actionError ? operationDiagnostic : undefined
  const authenticationRequired = [
    actionError,
    composerError,
    currentTurnOutcome?.outcome.kind === 'failed' ? currentTurnOutcome.outcome.error : undefined,
    showLegacyRunError ? legacyDisplayState?.error : undefined
  ].some(isAgentAuthenticationRequired)
  const agentSetupError = [
    actionError,
    composerError,
    currentTurnOutcome?.outcome.kind === 'failed' ? currentTurnOutcome.outcome.error : undefined,
    showLegacyRunError ? legacyDisplayState?.error : undefined
  ].find(isAgentSetupRequired)
  const agentSetup = resolveAgentSetupRecovery(agentSetupError)
  const currentTurnAgentSetup =
    currentTurnOutcome?.outcome.kind === 'failed' &&
    isAgentSetupRequired(currentTurnOutcome.outcome.error)
  const resolvedActionError =
    actionErrorDuplicatesTurn || isInsufficientBalanceRunFailure(actionError)
      ? undefined
      : isAgentAuthenticationRequired(actionError)
        ? undefined
        : isAgentSetupRequired(actionError)
          ? undefined
          : ((isClaudeCliCompatibilityError(actionError ?? '')
              ? t(
                  'The installed Claude Code CLI is incompatible or its version could not be verified. Update Claude Code to 2.1.118 or later, then re-detect it in Settings.'
                )
              : undefined) ??
            localizeImageAnnotationSourceError(actionError, t) ??
            localizeVisionRunFailure(actionError, t) ??
            (actionError ? resolveRunError(actionError) : undefined))
  let resumeErrorDescription = resolvedActionError
  if (resumeDiagnostic && resolvedActionError) {
    if (/timed out/i.test(resumeDiagnostic.detail)) {
      resumeErrorDescription = t(
        'The agent did not respond in time. Your conversation is preserved. Try Resume again.'
      )
    } else if (
      /Runtime Segment does not match the adopted Agent context/i.test(resumeDiagnostic.detail)
    ) {
      resumeErrorDescription = t(
        'The selected agent could not be attached to this conversation. Try Resume again.'
      )
    } else if (isReportableRunFailure(actionError)) {
      resumeErrorDescription = t('Your conversation is preserved. Try Resume again.')
    }
  }
  const errorKey = JSON.stringify([
    activeSession?.id,
    legacyDisplayState?.status === 'error' ? legacyDisplayState.error : null,
    actionError,
    // An explicit recovery attempt must reveal its failure even when the provider
    // returns the same diagnostic that the user previously dismissed.
    isResuming
  ])
  const showVisionModelSettings =
    visionRunFailureMessage(actionError) === VISION_MODEL_NOT_CONFIGURED_MESSAGE ||
    (showLegacyRunError &&
      visionRunFailureMessage(legacyDisplayState?.error) === VISION_MODEL_NOT_CONFIGURED_MESSAGE)
  const hasUnsupportedCodexRunError =
    isUnsupportedCodexAcpVersionError(legacyDisplayState?.error) ||
    isCodexCliCompatibilityError(legacyDisplayState?.error)
  const showLegacyRunErrorRow =
    !isInsufficientBalanceRunFailure(legacyDisplayState?.error) &&
    !isAgentAuthenticationRequired(legacyDisplayState?.error) &&
    !isAgentSetupRequired(legacyDisplayState?.error) &&
    showLegacyRunError &&
    (!showSessionRecovery || hasUnsupportedCodexRunError)
  const showCodexSettings =
    isUnsupportedCodexAcpVersionError(actionError) ||
    isCodexCliCompatibilityError(actionError) ||
    (showLegacyRunError && hasUnsupportedCodexRunError)
  // Only unknown/opaque ACP-layer failures offer the "Report error → GitHub issue" affordance. The
  // reportability is resolved at failure time and persisted on the Turn Outcome (errorReportable):
  // a model-provider error is tagged non-reportable at the ACP layer, and an app-crafted reminder is
  // recognized by its own text. The Session-level flag is only read for legacy display; fall back to
  // classifying the raw error for sessions persisted before the flag existed (undefined).
  const isRunErrorReportable =
    !hasUnsupportedCodexRunError &&
    (legacyDisplayState?.errorReportable ?? isReportableRunFailure(legacyDisplayState?.error))
  const activeSpecialist = specialistId
    ? specialistItems.find((item) => item.kind === 'custom' && item.id === specialistId)
    : undefined
  const selectedSpecialist = specialistId
    ? specialistItems.find((item) => item.kind !== 'reviewer' && item.id === specialistId)
    : undefined
  const specialistComposerColor =
    selectedSpecialist && selectedSpecialist.kind !== 'reviewer' && !specialistUnavailable
      ? getAvatarColor(selectedSpecialist.colorKey)
      : undefined
  const effectiveSpecialistSkills = resolveRendererSpecialistSkills(
    activeSpecialist?.kind === 'custom' ? activeSpecialist : undefined,
    { skills: catalogSkills }
  )
  const allowedSkillIds =
    effectiveSpecialistSkills.kind === 'specialist'
      ? effectiveSpecialistSkills.skillIds
      : specialistId
        ? []
        : undefined

  const sessionActivities = isImported ? [] : (activeSession?.activities ?? [])
  const sessionPendingElicitations =
    activeSession && !isImported
      ? pendingElicitations.filter((request) => request.sessionId === activeSession.id)
      : []
  const pendingCredentialRequest = isImported ? undefined : permissions.credentialRequests[0]
  // Runtime requests and activity events can reach the renderer in either order. Whichever arrives
  // first must reserve the single bottom interaction lane so the ordinary composer never competes
  // with a question that is waiting for an answer. A projection without a live request is
  // actionable only when its durable context can reconstruct that request.
  const livePendingElicitationRequest = sessionPendingElicitations.find((request) => {
    const state = sessionActivities.find((activity) => activity.id === request.toolCallId)
      ?.elicitation?.state
    return state === undefined || state === 'pending'
  })
  const pendingElicitationActivity = livePendingElicitationRequest
    ? sessionActivities.find((activity) => activity.id === livePendingElicitationRequest.toolCallId)
    : sessionActivities.find(
        (activity) =>
          activity.elicitation?.state === 'pending' &&
          activity.elicitation.durable?.kind === 'agent-user-choice'
      )
  const restoredElicitation = pendingElicitationActivity?.elicitation
  const pendingElicitationRequest: PendingElicitationRequest | undefined =
    livePendingElicitationRequest ??
    (activeSession &&
    pendingElicitationActivity &&
    restoredElicitation?.state === 'pending' &&
    restoredElicitation.durable
      ? {
          requestId: restoredElicitation.durable.requestId,
          sessionId: activeSession.id,
          toolCallId: pendingElicitationActivity.id,
          message: restoredElicitation.message,
          fields: restoredElicitation.fields,
          durable: restoredElicitation.durable
        }
      : undefined)
  const pendingElicitation: ElicitationProjection | undefined =
    pendingElicitationActivity?.elicitation?.state === 'pending'
      ? pendingElicitationActivity.elicitation
      : !pendingElicitationActivity && pendingElicitationRequest
        ? {
            message: pendingElicitationRequest.message,
            fields: pendingElicitationRequest.fields,
            state: 'pending'
          }
        : undefined
  const rootPermissionRequests = isImported
    ? []
    : pendingPermissions.filter((request) => !request.delegated)
  const hadRootPermissionRequestsRef = useRef(false)
  useEffect(() => {
    const hasRootPermissionRequests = rootPermissionRequests.length > 0
    if (
      hadRootPermissionRequestsRef.current &&
      !hasRootPermissionRequests &&
      activeSession?.id !== undefined
    ) {
      // The decision button lives inside the blocking overlay. Wait until its unmount and the
      // browser's own focus cleanup have completed before returning focus to the composer.
      let cancelled = false
      let timer: number | undefined
      let attempts = 0
      const focusComposerWhenAvailable = (): void => {
        if (cancelled) return
        const editor = composerFormRef.current?.querySelector<HTMLElement>(
          '[role="textbox"][contenteditable="true"]'
        )
        if (editor && editor.closest('[hidden], [inert], [aria-hidden="true"]') === null) {
          editor.focus()
          if (document.activeElement === editor) {
            window.dispatchEvent(new CustomEvent(FOCUS_COMPOSER_EVENT))
            return
          }
        }
        attempts += 1
        if (attempts < 60) timer = window.setTimeout(focusComposerWhenAvailable, 16)
      }
      const frame = window.requestAnimationFrame(focusComposerWhenAvailable)
      hadRootPermissionRequestsRef.current = hasRootPermissionRequests
      return () => {
        cancelled = true
        window.cancelAnimationFrame(frame)
        if (timer !== undefined) window.clearTimeout(timer)
      }
    }
    hadRootPermissionRequestsRef.current = hasRootPermissionRequests
    return undefined
  }, [activeSession?.id, rootPermissionRequests.length])
  const rootPermissionPending =
    rootPermissionRequests.length > 0 ? true : pendingPermissions.length > 0 ? false : undefined
  const presentedRootPermissionPending =
    pendingInteractionFacts?.rootPermissionPending || rootPermissionPending
  const actionability = activeSession
    ? projectSessionActionability(activeSession, {
        rootPermissionPending: presentedRootPermissionPending,
        credentialPending: pendingCredentialRequest ? true : undefined,
        presentedWaitReason: pendingInteractionFacts?.rootPermissionPending
          ? 'waiting-permission'
          : pendingCredentialRequest
            ? 'waiting-for-user'
            : undefined,
        elicitationPending: pendingElicitation ? true : undefined,
        planPending:
          pendingPlan !== undefined
            ? true
            : activePlanReviewKey && resolvedPlanKey === activePlanReviewKey
              ? false
              : undefined
      })
    : undefined
  // Independent approvals keep their decision controls in the application dialog. Keep the
  // draft visible behind that dialog rather than mounting an empty ACP permission panel.
  const permissionInApplicationDialog =
    pendingInteractionFacts?.rootPermissionPending &&
    rootPermissionRequests.length === 0 &&
    activeSession?.runtimeContext?.permission?.state !== 'pending'
  const visibleBlockingInteraction =
    rootPermissionRequests.length > 0
      ? 'permission'
      : pendingCredentialRequest
        ? 'credential'
        : pendingElicitation
          ? 'elicitation'
          : pendingPlan
            ? 'plan'
            : undefined
  const blockingInteraction = permissionInApplicationDialog
    ? visibleBlockingInteraction
    : (actionability?.blockingInteraction ?? visibleBlockingInteraction)
  const hasPendingPermission = blockingInteraction === 'permission'
  const hasPendingCredential = blockingInteraction === 'credential'
  const delegatedQuestion = projectDelegatedQuestionQueue(activeSession)[0]
  const packageOperation = usePackageOperationStore((state) => state.operation)
  const packageLocked = sessionExportLocked(packageOperation, activeSession)
  const ordinaryComposerBlocked = Boolean(blockingInteraction || packageLocked)

  useEffect(() => {
    let tooltipEscape: KeyboardEvent | undefined
    const rememberTooltipEscape = (event: KeyboardEvent): void => {
      const target = event.target
      // Radix consumes Escape while dismissing a tooltip. Remember that non-interactive layer
      // before dismissal removes it, so the same key can also leave keyboard navigation.
      tooltipEscape =
        event.key === 'Escape' &&
        target instanceof HTMLElement &&
        target
          .getAttribute('aria-describedby')
          ?.split(/\s+/)
          .some((id) => document.getElementById(id)?.getAttribute('role') === 'tooltip')
          ? event
          : undefined
    }
    const returnToComposer = (event: KeyboardEvent): void => {
      const target = event.target
      if (
        event.key !== 'Escape' ||
        (event.defaultPrevented && tooltipEscape !== event) ||
        event.isComposing ||
        event.repeat ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        !canEditDraft ||
        ordinaryComposerBlocked ||
        !(target instanceof HTMLElement) ||
        !target.matches(':focus-visible') ||
        target.closest(
          'input, textarea, [contenteditable="true"], [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]'
        ) ||
        document.querySelector(
          '[role="dialog"]:not([data-state="closed"]), [role="alertdialog"]:not([data-state="closed"])'
        )
      ) {
        return
      }
      event.preventDefault()
      setComposerRestoreFocusRequest((request) => (request ?? 0) + 1)
    }
    // Bubble after control, menu and mention handlers have had a chance to consume Escape.
    window.addEventListener('keydown', rememberTooltipEscape, true)
    window.addEventListener('keydown', returnToComposer)
    return () => {
      window.removeEventListener('keydown', rememberTooltipEscape, true)
      window.removeEventListener('keydown', returnToComposer)
    }
  }, [canEditDraft, ordinaryComposerBlocked])
  const rootTurnBusy = Boolean(
    blockingInteraction ||
    actionability?.activity === 'running' ||
    activeSession?.compacting ||
    activeSession?.fixLoopActive
  )
  const promptAdmissionPending = view.runtimePromptInFlight === false

  // Re-attaches the interrupted session; on success the banner unmounts, so guard the state update.
  const handleResume = async (): Promise<void> => {
    const sessionId = activeSession?.id
    if (!canResumeSession || !sessionId || isResuming || isStopping || rootTurnBusy) return

    await submissions.submitResume(sessionId, onResumeSession)
  }
  // The scroller memo compares this object by identity, so keep it stable across draft edits:
  // callbacks read the latest render's handlers through a ref instead of being recreated.
  const turnOutcomeHandlers = {
    retryArtifact: (promptMessageId: string): void => {
      if (activeSession) workflows.artifactFinalization.request(activeSession.id, promptMessageId)
    },
    reportError
  }
  const turnOutcomeHandlersRef = useRef(turnOutcomeHandlers)
  useLayoutEffect(() => {
    turnOutcomeHandlersRef.current = turnOutcomeHandlers
  })
  const artifactRetryingPromptMessageId = workflows.artifactFinalization.retryingPromptMessageId
  const artifactRetryDisabled = isImported || workflows.artifactFinalization.running
  const settingsAction = useCallback(
    (
      error: string | null | undefined
    ): { label: string; testId?: string; onClick: () => void } | undefined => {
      const skillAdmission = resolveSkillAdmissionRecovery(error)
      if (skillAdmission) {
        return {
          label: t(skillAdmission.actionLabelKey),
          testId: `skill-admission-${skillAdmission.panel}`,
          onClick: () => {
            if (skillAdmission.panel === 'skills') {
              if (skillAdmission.skillId) openSomaSkillDetail(skillAdmission.skillId)
              else openSomaSkillLibrary()
              return
            }
            if (skillAdmission.panel === 'specialists') {
              openSomaSpecialistLibrary()
              return
            }
            openSettingsToPanel(skillAdmission.panel)
          }
        }
      }
      const setup = resolveAgentSetupRecovery(error)
      if (setup) {
        return {
          label: t(setup.actionLabelKey),
          onClick: () => openSettingsToPanel(setup.panel)
        }
      }
      const vision = visionRunFailureMessage(error) === VISION_MODEL_NOT_CONFIGURED_MESSAGE
      const codex = isUnsupportedCodexAcpVersionError(error) || isCodexCliCompatibilityError(error)
      if (isInsufficientBalanceRunFailure(error)) {
        return {
          label: t('Point top-up'),
          onClick: () => openAccount({ focus: 'topup' })
        }
      }
      return vision || codex
        ? {
            label: vision ? t('Model settings') : t('Agent settings'),
            onClick: () => openSettingsToPanel(vision ? 'model' : 'agent')
          }
        : undefined
    },
    [openAccount, openSettingsToPanel, t]
  )
  const actionErrorSettingsAction = settingsAction(actionError)
  const turnOutcomeActions = useMemo<TurnOutcomeActions>(
    () => ({
      artifactRetryingPromptMessageId,
      artifactRetryDisabled,
      onRetryArtifact: (promptMessageId) =>
        turnOutcomeHandlersRef.current.retryArtifact(promptMessageId),
      resolveError: resolveRunError,
      onReportError: (error) => turnOutcomeHandlersRef.current.reportError(error),
      settingsAction
    }),
    [artifactRetryDisabled, artifactRetryingPromptMessageId, resolveRunError, settingsAction]
  )

  // Submits the current doc, passing the ids of any skills picked as inline chips.
  const handleWslSetupCommand = async (): Promise<void> => {
    if (!canEditDraft) return
    try {
      const status = await window.api.settings.getWsl2BashPreviewStatus()
      if (!status.available) {
        onSetComposerError(
          t('WSL2 setup is unavailable on this system ({{reason}}).', {
            reason: status.reason
          })
        )
        return
      }
      if (!(await workflows.wslSetup.start())) {
        onSetComposerError(t('Soma could not open the WSL2 setup conversation.'))
      }
    } catch {
      onSetComposerError(t('Soma could not open the WSL2 setup conversation.'))
    }
  }

  const buildGoalForSend = (): SessionGoal | undefined => {
    if (!goalPanelOpen) return activeGoal?.status === 'active' ? activeGoal : undefined
    const objective = goalDraft.objective.trim() || docToText(draftDoc).trim()
    if (!objective) return activeGoal
    const now = Date.now()
    const successCriteria = goalDraft.successCriteria.trim()
    const constraints = goalDraft.constraints.trim()
    return {
      objective,
      ...(successCriteria ? { successCriteria } : {}),
      ...(constraints ? { constraints } : {}),
      status: 'active',
      createdAt: activeGoal?.createdAt ?? now,
      updatedAt: now
    }
  }

  const persistGoalDraft = (): void => {
    const goal = buildGoalForSend()
    if (!goal) return
    if (activeSession) {
      useSessionStore.getState().setSessionGoal(activeSession.id, goal)
      composer.actions.setDraftGoal(undefined)
    } else {
      setPendingGoal(goal)
      composer.actions.setDraftGoal(goal)
    }
  }

  const openGoalPanel = (): void => {
    setGoalDraft(goalDraftFromGoal(activeGoal))
    setGoalPanelOpen(true)
  }

  const removeGoal = (): void => {
    if (activeSession) useSessionStore.getState().setSessionGoal(activeSession.id, undefined)
    setPendingGoal(undefined)
    composer.actions.setDraftGoal(undefined)
    setGoalDraft(emptyGoalDraft())
    setGoalPanelOpen(false)
  }

  const completeGoal = (completion: SessionGoalCompletion): void => {
    if (!activeGoal) return
    const completed: SessionGoal = {
      ...activeGoal,
      status: 'completed',
      completion,
      updatedAt: Date.now()
    }
    if (activeSession) useSessionStore.getState().setSessionGoal(activeSession.id, completed)
    else {
      setPendingGoal(completed)
      composer.actions.setDraftGoal(completed)
    }
    setGoalPanelOpen(false)
  }

  const handleSubmit = (): void => {
    if (!canEditDraft) return
    if (docToText(draftDoc).trim() === '/setup-wsl') {
      void handleWslSetupCommand()
      return
    }
    const goal = buildGoalForSend()
    if (activeSession && goal) useSessionStore.getState().setSessionGoal(activeSession.id, goal)
    if (accountRequired) {
      submitAfterAuthentication({ forcedSkillIds: docToSkillIds(draftDoc), goal })
      return
    }
    if (!effectiveCanSend) return
    if (!activeSession && goal) {
      // The first message carries the pending goal into its Session. Do not resurrect it on the new
      // research page after the Session exists.
      composer.actions.setDraftGoal(undefined)
    }
    if (goalMode && hasTextDraft) {
      onPlanFirst(docToSkillIds(draftDoc), goal)
      setGoalPanelOpen(false)
      return
    }
    onSendMessage(docToSkillIds(draftDoc), goal)
    setGoalPanelOpen(false)
  }

  // The "Your files" menu appends a linked-folder mention straight into the owned draft doc (the
  // same appendArtifactMention path Global Search uses); ComposerEditor syncs the chip into the DOM.
  const handleInsertFileReference = (reference: LinkedFolderFileReference): void => {
    if (!canEditDraft) return
    onValidatedDraftDocChange(appendArtifactMention(draftDoc, reference))
  }

  const handleBranchInNewSession = (): void => {
    if (!effectiveCanSend || !onBranchInNewSession || !canBranchInNewSession) return
    onBranchInNewSession(docToSkillIds(draftDoc))
  }

  const respondToPendingPlan = async (
    response: { decision: 'approved' | 'rejected' } | { feedback: string }
  ): Promise<void> => {
    if (!activeSession || !pendingPlan || !canRespondToPlan) return
    if (!activeSession.activeRun) {
      await onRespondToRestoredPlan(response)
      return
    }
    await respondToSessionPlan(
      {
        projectId: activeSession.projectId,
        sessionId: activeSession.id,
        projection: pendingPlan
      },
      response,
      { onSessionSizeLimit }
    )
  }

  const openPendingPlan = (): void => {
    if (!activeSession || !pendingPlan) return
    usePreviewWorkbenchStore.getState().upsertAndActivateItem(
      createSessionPlanPreviewItem(
        activeSession.id,
        activeSession.projectId,
        // Version-scoped id keeps this tab identical to the progress chip / "view plan" entry.
        pendingPlan.artifactVersionId
      )
    )
  }

  const hasTextDraft = draftDoc.nodes.some(
    (node) => node.type === 'text' && node.text.trim().length > 0
  )
  const hasComposerContent = draftDoc.nodes.some(
    (node) => node.type !== 'text' || node.text.trim().length > 0
  )
  const canAttemptSend =
    effectiveCanSend || (accountRequired && !modelUnavailable && hasComposerContent)
  const pastedTextNodes = draftDoc.nodes.filter(
    (node): node is ComposerPastedTextNode => node.type === 'pasted-text'
  )
  const pastedTextById = new Map(pastedTextNodes.map((node) => [node.id, node]))
  const pastedTextByAttachmentId = new Map(
    pastedTextNodes.flatMap((node) =>
      node.attachmentId ? ([[node.attachmentId, node]] as const) : []
    )
  )
  const canPlanFirst = effectiveCanSend && hasTextDraft
  const hasSideChatDraft = hasTextDraft || annotations.length > 0
  const openSideChatReason =
    sideChatController.openDisabledReason ??
    sideChatBlockMessage(sideChatBlock({ action: 'open', parent: activeSession }), t)
  const sendSideChatReason =
    sideChatDisabledReason ??
    sideChatBlockMessage(
      sideChatBlock({
        action: 'send',
        parent: activeSession,
        hasAttachments: attachments.length > 0 || attachmentTransfers.length > 0,
        hasContent: hasSideChatDraft
      }),
      t
    )
  const canOpenSideChat = !openSideChatReason && Boolean(sideChatController.createDraft)
  const canStartSideChat = !sendSideChatReason
  const canRetrySideChatHydration = Boolean(onRetrySideChatHydration)
  const canOpenSendOptions =
    canPlanFirst ||
    canOpenSideChat ||
    canStartSideChat ||
    canRetrySideChatHydration ||
    (effectiveCanSend && Boolean(onBranchInNewSession) && canBranchInNewSession)

  const handlePlanFirst = (): void => {
    if (!canPlanFirst) return
    onPlanFirst(docToSkillIds(draftDoc))
  }

  const sendsSideChatDraft = hasSideChatDraft && canStartSideChat
  const sideChatHint =
    openSideChatReason ??
    (sendsSideChatDraft
      ? t('Send draft to Side chat')
      : t('Opens an empty Side chat; keeps your draft.'))
  const handleSideChat = (): void => {
    if (!canOpenSideChat) return
    if (sendsSideChatDraft) onStartSideChat()
    else sideChatController.createDraft?.()
  }
  const sideChatMenuItems = (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuItem
            data-testid="menu-side-chat"
            aria-disabled={!canOpenSideChat}
            className="h-8 whitespace-nowrap aria-disabled:cursor-not-allowed aria-disabled:opacity-50 [@media(pointer:coarse)]:min-h-11"
            onSelect={(event) => {
              if (!canOpenSideChat) event.preventDefault()
              else handleSideChat()
            }}
          >
            <MessageCircleMore className="mr-2 size-4 shrink-0 text-text-300" aria-hidden="true" />
            {t('New side chat')}
          </DropdownMenuItem>
        </TooltipTrigger>
        <TooltipContent side="left">{sideChatHint}</TooltipContent>
      </Tooltip>
      {canRetrySideChatHydration ? (
        <DropdownMenuItem data-testid="menu-retry-side-chat" onSelect={onRetrySideChatHydration}>
          {t('Retry Side chat restore')}
        </DropdownMenuItem>
      ) : null}
    </>
  )

  // Converts the hidden file input selection into the shared staging callback.
  const handleAttachmentInputChange = (event: React.ChangeEvent<HTMLInputElement>): void => {
    const files = Array.from(event.target.files ?? [])

    // Reset the input so choosing the same file again still triggers a change event.
    event.target.value = ''

    if (files.length > 0) {
      onStageAttachmentFiles(files)
    }
  }

  // Treats pasted clipboard files exactly like selected files, then keeps text paste behavior intact.
  const handleMessageDraftPaste = (event: React.ClipboardEvent<HTMLDivElement>): void => {
    if (!canEditDraft || isUploadingAttachments) return

    const files = Array.from(event.clipboardData.files)

    if (files.length === 0) return

    event.preventDefault()
    onStageAttachmentFiles(files)
  }

  const handleRemoveAttachment = (attachment: (typeof attachments)[number]): void => {
    onRemoveAttachment(attachment)
    if (pastedTextByAttachmentId.has(attachment.id)) {
      setComposerRestoreFocusRequest((request) => (request ?? 0) + 1)
    }
  }

  const handleCancelAttachmentTransfer = (transfer: (typeof attachmentTransfers)[number]): void => {
    onCancelAttachmentTransfer(transfer)
    if (transfer.pastedTextId) {
      setComposerRestoreFocusRequest((request) => (request ?? 0) + 1)
    }
  }

  const handleLocatePastedText = (pastedTextId: string): void => {
    const attachment = document.getElementById(pastedTextAttachmentDomId(pastedTextId))
    if (!attachment) return
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    attachment.scrollIntoView?.({
      behavior: reducedMotion ? 'auto' : 'smooth',
      block: 'nearest',
      inline: 'nearest'
    })
    attachment.animate?.(
      reducedMotion
        ? [{ opacity: 1 }, { opacity: 0.72 }, { opacity: 1 }]
        : [
            { transform: 'scale(1)', opacity: 1 },
            { transform: 'scale(1.012)', opacity: 0.72 },
            { transform: 'scale(1)', opacity: 1 }
          ],
      {
        duration: reducedMotion ? 140 : 480,
        easing: 'cubic-bezier(0.16, 1, 0.3, 1)'
      }
    )
  }

  return (
    <ResizablePanel id="main-content" defaultSize="60%" minSize="42%">
      <ProjectPackageDropZone
        projectId={sessionImport?.projectId ?? ''}
        projectName={sessionImport?.projectName ?? t('Project')}
        canImport={sessionImport?.canImport ?? false}
        canAttach={canEditDraft && !isUploadingAttachments && !ordinaryComposerBlocked}
        onFiles={onStageAttachmentFiles}
        data-testid="workspace-file-drop-zone"
        className="relative flex h-full min-w-0 flex-col overflow-hidden bg-bg-000 p-[6px] pl-4 max-md:p-0"
        data-session-id={activeSession?.id ?? ''}
        data-agent-running={activeSession?.status === 'running' ? 'true' : 'false'}
      >
        <header
          data-testid="conversation-header"
          className={`flex shrink-0 items-center gap-2 px-4 pb-3 pt-2 max-md:px-2 max-md:pb-2 max-md:pt-[max(env(safe-area-inset-top),0.5rem)] ${
            isPreviewPanelCollapsed ? 'min-[900px]:pr-12' : ''
          }`}
        >
          <button
            type="button"
            className="grid size-9 shrink-0 place-items-center rounded-lg text-text-300 hover:bg-surface-control-hover hover:text-text-000 min-[900px]:hidden"
            aria-label={t('Open navigation')}
            onClick={onOpenSidebar}
          >
            <Menu className="size-5" strokeWidth={2} aria-hidden="true" />
          </button>
          <h1 className="flex min-w-0 flex-1 items-center gap-2 text-[13px] font-semibold text-text-000">
            {activeSession ? (
              <SessionInfoPopover
                key={activeSession.id}
                session={activeSession}
                sourceSession={sourceSession}
                onOpenSession={sessionTools.openSession}
                onEdit={sessionTools.editSession}
                onTogglePin={sessionTools.togglePin}
              />
            ) : null}
            {projectName ? (
              <>
                {activeSession ? (
                  <span className="text-text-300" aria-hidden="true">
                    ·
                  </span>
                ) : null}
                <span
                  data-testid="conversation-project-name"
                  className="truncate text-xs font-normal text-text-300"
                  title={projectName}
                >
                  {projectName}
                </span>
              </>
            ) : null}
          </h1>
          {activeSession && (
            <button
              type="button"
              data-testid="conversation-research-replay"
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-text-300 transition-colors hover:bg-surface-control-hover hover:text-text-000 focus-visible:keyboard-focus"
              aria-label={t('View replay')}
              title={t('Research replay')}
              onClick={() => activateSessionReplay(activeSession)}
            >
              <Play className="size-4 shrink-0" strokeWidth={2} aria-hidden="true" />
              <span className="max-md:hidden">{t('Research replay')}</span>
            </button>
          )}
          {activeSession && sessionTools.exportDiagnostics && (
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger
                  asChild
                  onFocus={(event) => {
                    if (!event.currentTarget.matches(':focus-visible')) event.preventDefault()
                  }}
                >
                  <button
                    type="button"
                    className={conversationHeaderIconButtonClassName}
                    aria-label={t('Export diagnostics…')}
                    onClick={() => sessionTools.exportDiagnostics?.(activeSession)}
                  >
                    <Stethoscope className="size-4" strokeWidth={2} aria-hidden="true" />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="bottom" align="end" className="space-y-2 p-3 leading-relaxed">
                  <p className="font-medium">{t('Export diagnostics…')}</p>
                  <p>
                    {t(
                      'If this session fails or behaves unexpectedly, export a diagnostic package to help developers investigate.'
                    )}
                  </p>
                  <p>
                    {t(
                      'Choose diagnostic metadata to include. Private content fields are excluded. Saved locally; nothing is uploaded or sent to an LLM.'
                    )}
                  </p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )}
          {activeSession && (
            <SessionHeaderMenu
              key={activeSession.id}
              session={activeSession}
              bindings={sessionTools.menuBindings}
              createSideChat={sideChatController.createDraft}
              credentialPending={pendingCredentialRequest !== undefined}
              rootPermissionPending={presentedRootPermissionPending}
              disabledReason={openSideChatReason}
              researchActions={['view-replay', 'discuss']}
              researchItems={
                <>
                  {activeBranchPlan ? (
                    <>
                      <DropdownMenuItem
                        data-testid="menu-view-plan"
                        onSelect={() => {
                          usePreviewWorkbenchStore
                            .getState()
                            .upsertAndActivateItem(
                              createSessionPlanPreviewItem(
                                activeSession.id,
                                activeSession.projectId,
                                activeBranchPlan.artifactVersionId
                              )
                            )
                        }}
                      >
                        <BookOpen className="mr-2 size-4 text-text-300" aria-hidden="true" />
                        <span className="flex-1">{t('View plan')}</span>
                        <span className="text-xs text-text-300">
                          {activeBranchPlan.counts.completed}/{activeBranchPlan.counts.steps}
                        </span>
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                    </>
                  ) : null}
                  <DropdownMenuItem
                    data-testid="menu-request-review"
                    disabled={!canEditDraft || isRequestReviewDisabled || isReviewing}
                    aria-busy={isReviewing || undefined}
                    onSelect={() => {
                      if (canEditDraft && !isRequestReviewDisabled && !isReviewing) {
                        onRequestReview()
                      }
                    }}
                    className="items-center gap-2"
                  >
                    {isReviewing ? (
                      <Loader2
                        className="size-4 shrink-0 animate-spin text-text-200 motion-reduce:animate-none"
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                    ) : (
                      <ScanEye
                        className="size-4 shrink-0 text-text-200"
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                    )}
                    <span className="text-[13px] font-medium leading-5">
                      {isReviewing ? t('Reviewing…') : t('Request review')}
                    </span>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <DropdownMenuItem
                        data-testid="menu-save-as-skill"
                        aria-disabled={isSaveAsSkillDisabled}
                        aria-busy={isSavingAsSkill}
                        onSelect={(event) => {
                          if (isSaveAsSkillDisabled) {
                            event.preventDefault()
                            return
                          }
                          onSaveAsSkill()
                        }}
                        className={cn(
                          'items-center gap-2',
                          isSaveAsSkillDisabled && 'cursor-not-allowed opacity-50'
                        )}
                      >
                        {isSavingAsSkill ? (
                          <Loader2
                            className="size-4 shrink-0 animate-spin text-text-200 motion-reduce:animate-none"
                            strokeWidth={2}
                            aria-hidden="true"
                          />
                        ) : (
                          <BookMarked
                            className="size-4 shrink-0 text-text-200"
                            strokeWidth={2}
                            aria-hidden="true"
                          />
                        )}
                        <span className="text-[13px] font-medium leading-5">
                          {isSavingAsSkill ? t('Saving as skill…') : t('Save as skill')}
                        </span>
                      </DropdownMenuItem>
                    </TooltipTrigger>
                    {saveAsSkillDisabledReason ? (
                      <TooltipContent
                        side="left"
                        className="max-w-[280px] px-3 py-2 leading-5 whitespace-normal"
                      >
                        {saveAsSkillDisabledReason}
                      </TooltipContent>
                    ) : null}
                  </Tooltip>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    data-testid="menu-context-window"
                    onSelect={() => setIsContextWindowOpen(true)}
                  >
                    <ChartNoAxesCombined className="mr-2 size-4 text-text-300" aria-hidden="true" />
                    {t('Context window')}
                  </DropdownMenuItem>
                </>
              }
            />
          )}
          <PackageExportProgressButton />
          <button
            type="button"
            className={`grid size-8 shrink-0 place-items-center rounded-lg hover:bg-surface-control-hover min-[900px]:hidden ${
              isPreviewPanelCollapsed ? 'text-action-panel-toggle' : 'text-primary'
            }`}
            aria-label={t(
              isPreviewPanelCollapsed ? 'Expand preview panel' : 'Collapse preview panel'
            )}
            aria-expanded={!isPreviewPanelCollapsed}
            aria-controls="right-panel"
            onClick={onTogglePreviewPanel}
          >
            <PanelRight className="size-4" strokeWidth={2} fill="none" aria-hidden="true" />
          </button>
        </header>
        <PackageOperationIndicator />

        {isNewConversation ? null : activeSession?.contentLoaded === false ? (
          <SessionSwitchSkeleton />
        ) : (
          <WorkspaceMessageEditStateProvider canEditMessage={canEditMessage}>
            <WorkspaceMessageScroller
              activeSession={activeSession}
              sessionImport={sessionImport}
              onStartResearch={
                canEditDraft && !hasComposerContent
                  ? (prompt) => {
                      onValidatedDraftDocChange(docFromText(prompt))
                      window.dispatchEvent(new CustomEvent(FOCUS_COMPOSER_EVENT))
                    }
                  : undefined
              }
              onOpenLibraryMention={layout.onOpenLibraryMention}
              forkSourceContent={
                activeSession?.branchSource && sessionTools.openSession ? (
                  <div className="mb-2 flex items-center gap-2 text-xs">
                    <span className="h-px flex-1 bg-border" aria-hidden="true" />
                    <GitBranch className="size-3 text-muted-foreground" aria-hidden="true" />
                    <button
                      type="button"
                      className="text-primary hover:underline"
                      onClick={() =>
                        sessionTools.openSession?.(activeSession.branchSource!.sessionId)
                      }
                    >
                      {sourceSessionNumber !== undefined
                        ? t('Continued from chat #{{number}}', { number: sourceSessionNumber })
                        : t('Continued from chat')}
                    </button>
                    <span className="h-px flex-1 bg-border" aria-hidden="true" />
                  </div>
                ) : null
              }
              credentialPending={pendingCredentialRequest !== undefined}
              visiblePermissionPending={!isImported && pendingPermissions.length > 0}
              optimisticMessage={optimisticMessage}
              isResumingSession={isResuming}
              notebookReference={notebookReference}
              onSendEditedMessage={onSendEditedMessage}
              canBranchInNewSession={canBranchInNewSession}
              onBranchInNewSession={onBranchFromAgentMessage}
              pendingElicitations={sessionPendingElicitations}
              handoffLifecycleSource={workspaceHandoffLifecycleClient}
              onRetryHandoff={(request) => workspaceHandoffLifecycleClient.retry(request)}
              reportPresentationRevealing
              turnOutcomeActions={turnOutcomeActions}
              annotations={annotations}
              onAddAnnotation={handleAddTranscriptAnnotation}
              onUpdateAnnotationNote={handleUpdateTranscriptAnnotation}
              onRemoveAnnotation={onRemoveAnnotation}
              onAnnotationError={handleTranscriptAnnotationError}
            />
          </WorkspaceMessageEditStateProvider>
        )}

        <div
          ref={composerDockRef}
          data-testid="conversation-composer-dock"
          data-placement={isNewConversation ? 'start' : 'bottom'}
          className={cn('relative shrink-0', isNewConversation && 'min-h-0 flex-1 overflow-y-auto')}
        >
          <div
            aria-hidden="true"
            data-testid="composer-surface-fade"
            className={cn(
              'pointer-events-none absolute inset-x-0 border-t border-border-300 bg-bg-000',
              isNewConversation && 'hidden',
              hasPendingPermission || pendingElicitation ? '-top-18 h-18' : '-top-12 h-12'
            )}
          />

          <div
            className={cn(
              'relative z-10 px-2 pb-[max(env(safe-area-inset-bottom),0.5rem)] md:px-4 md:pb-[6px]',
              isNewConversation &&
                'soma-new-research-composer flex min-h-full flex-col justify-center py-6'
            )}
          >
            {/* Runtime and session errors stay near the composer so recovery is visible. */}
            <div className={cn(composerContentClassName, isNewConversation && 'max-w-[760px]')}>
              <div className="px-1 md:px-3">
                {nativeSendWaitGuidance ? (
                  <ErrorNotice
                    data-testid="native-send-wait-guidance"
                    inline
                    role="status"
                    tone="amber"
                    className="mb-2"
                    title={t('Message not sent yet')}
                    description={t(
                      'Soma has not handed this message to the model. Your text is preserved. Check the Agent runtime settings; when native sending is available, use the Send button manually.'
                    )}
                    primaryButton={{
                      label: t('Check Agent settings'),
                      testId: 'native-send-wait-settings',
                      onClick: () => openSettingsToPanel('agent')
                    }}
                  />
                ) : null}
                {persistenceBlocked ? (
                  <ErrorNotice
                    inline
                    role="alert"
                    title={t('Conversation storage limit reached')}
                    description={t(
                      'This conversation exceeded the 256 MiB storage limit. Its current run was stopped. Start a new conversation to keep working. Changes after the last successful save are not durable.'
                    )}
                  />
                ) : null}
                {sendStorageSlow && !persistenceBlocked ? (
                  <p role="status" className="mb-2 text-sm text-muted-foreground">
                    {t('Checking conversation storage…')}
                  </p>
                ) : null}
                {currentTurnOutcome &&
                !currentTurnAgentSetup &&
                !(
                  currentTurnOutcome.outcome.kind === 'failed' &&
                  isAgentAuthenticationRequired(currentTurnOutcome.outcome.error)
                ) ? (
                  <TurnOutcomeNotice
                    promptMessageId={currentTurnOutcome.promptMessageId}
                    outcome={currentTurnOutcome.outcome}
                    actions={turnOutcomeActions}
                  />
                ) : null}
                {conversation.planProjectionRecoveryError && activeSession ? (
                  <UnavailablePlanNotice
                    key={`${activeSession.id}:${String(activeSession.runtimeContext?.revision)}`}
                    session={activeSession}
                  />
                ) : null}
                {composerError &&
                !composerErrorDuplicatesTurn &&
                !isInsufficientBalanceRunFailure(composerError) &&
                !isAgentAuthenticationRequired(composerError) &&
                !isAgentSetupRequired(composerError) &&
                composerError !== actionError ? (
                  <div role="alert" className="mb-2">
                    <ErrorNotice
                      inline
                      icon={AlertTriangle}
                      tone="red"
                      title={resolveRunError(composerError)}
                      primaryButton={
                        composerError === projectResourceLockMessage
                          ? {
                              label: t('Update project resources'),
                              testId: 'refresh-project-resource-lock',
                              loading: previewingProjectResources,
                              onClick: () => void previewProjectResources()
                            }
                          : settingsAction(composerError)
                      }
                    />
                  </div>
                ) : null}
                {composerError &&
                !composerErrorDuplicatesTurn &&
                !isInsufficientBalanceRunFailure(composerError) &&
                composerError !== actionError &&
                composerErrorDetail ? (
                  <DiagnosticDetails detail={composerErrorDetail} />
                ) : null}
                {showSessionRecovery ? (
                  <SessionInterruptedBanner
                    message={
                      hasUnsupportedCodexRunError
                        ? t('This session was interrupted.')
                        : recoveryMessage
                    }
                    isDisabled={!canResumeSession || isStopping || rootTurnBusy}
                    isResuming={isResuming}
                    onResume={() => void handleResume()}
                  />
                ) : null}
                {authenticationRequired ? (
                  <ErrorNotice
                    className="mb-2"
                    title={t('Sign in to continue this conversation')}
                    description={t(
                      'The agent requires authentication. Open Model settings and sign in to your provider, then retry. Your conversation and draft are preserved.'
                    )}
                    primaryButton={{
                      label: t('Model settings'),
                      onClick: () => openSettingsToPanel('model')
                    }}
                  />
                ) : null}
                {agentSetup ? (
                  <ErrorNotice
                    className="mb-2"
                    data-testid="agent-setup-recovery"
                    title={t(agentSetup.titleKey)}
                    description={t(agentSetup.descriptionKey)}
                    primaryButton={{
                      label: t(agentSetup.actionLabelKey),
                      onClick: () => openSettingsToPanel(agentSetup.panel)
                    }}
                  />
                ) : null}
                {activeSession?.compacting ? (
                  // Auto-recovery after a request-size overflow: a neutral note, not the red error box,
                  // while the agent context is reset and the conversation is replayed as text.
                  <div className="mb-2 flex items-center gap-2 rounded-lg border border-border-200 bg-bg-200 px-3 py-2 text-[12px] leading-5 text-text-300">
                    <Loader2 className="size-3.5 animate-spin" strokeWidth={2} aria-hidden="true" />
                    {t('Compacting conversation to fit the context limit…')}
                  </div>
                ) : resolvedActionError || showLegacyRunErrorRow ? (
                  <DismissibleConversationError key={errorKey}>
                    {(onDismiss) => (
                      <>
                        {resolvedActionError && resumeDiagnostic ? (
                          <ErrorNotice
                            dismissButton={{ label: t('Dismiss error'), onClick: onDismiss }}
                            data-testid="resume-operation-error"
                            className="mb-2"
                            title={t('Could not resume this conversation')}
                            description={resumeErrorDescription ?? undefined}
                            secondaryButton={
                              activeSession && sessionTools.exportDiagnostics
                                ? {
                                    label: t('Export diagnostics…'),
                                    onClick: () => sessionTools.exportDiagnostics?.(activeSession)
                                  }
                                : undefined
                            }
                          >
                            <DiagnosticDetails
                              key={resumeDiagnostic.detail}
                              detail={resumeDiagnostic.detail}
                              copyable
                            />
                          </ErrorNotice>
                        ) : null}
                        {(resolvedActionError && !resumeDiagnostic) ||
                        showLegacyRunErrorRow ||
                        showVisionModelSettings ||
                        showCodexSettings
                          ? renderConversationError(
                              <>
                                {/* Keep a coexisting run failure and its report affordance visible. */}
                                {resolvedActionError && !resumeDiagnostic ? (
                                  <div className="flex flex-col items-start gap-2">
                                    <span className="min-w-0 break-words pr-6">
                                      {resolvedActionError}
                                    </span>
                                    {actionErrorDetail ? (
                                      <DiagnosticDetails detail={actionErrorDetail} copyable />
                                    ) : null}
                                    {actionError === projectResourceLockMessage ? (
                                      <button
                                        type="button"
                                        data-testid="refresh-project-resource-lock"
                                        disabled={previewingProjectResources}
                                        onClick={() => void previewProjectResources()}
                                        className="inline-flex h-7 items-center rounded-md border border-red-300 bg-red-100 px-2.5 font-medium text-red-800 hover:bg-red-200 disabled:cursor-progress disabled:opacity-60 dark:border-red-800 dark:bg-red-900/40 dark:text-red-200 dark:hover:bg-red-900/60"
                                      >
                                        {t('Update project resources')}
                                      </button>
                                    ) : actionErrorSettingsAction ? (
                                      <button
                                        type="button"
                                        data-testid={actionErrorSettingsAction.testId}
                                        onClick={actionErrorSettingsAction.onClick}
                                        className="inline-flex h-7 items-center rounded-md border border-red-300 bg-red-100 px-2.5 font-medium text-red-800 hover:bg-red-200 dark:border-red-800 dark:bg-red-900/40 dark:text-red-200 dark:hover:bg-red-900/60"
                                      >
                                        {actionErrorSettingsAction.label}
                                      </button>
                                    ) : null}
                                  </div>
                                ) : null}
                                {showLegacyRunErrorRow ? (
                                  <div className="flex flex-col items-stretch gap-2">
                                    <span className="min-w-0 break-words pr-6">
                                      {resolvedRunError}
                                    </span>
                                    {/* Actions stay with the run's own error, so the shown and reported text are
                            always the same error. Shown only for an unknown failure — a recognized one
                            (app guidance or a known provider error) keeps its message but is not a bug
                            worth a GitHub issue. */}
                                    {isRunErrorReportable ? (
                                      <div className="flex flex-wrap items-center justify-end gap-1 self-end">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            reportError(
                                              legacyDisplayState?.error ?? resolvedRunError
                                            )
                                          }
                                          className="inline-flex h-6 items-center gap-1 rounded-md border border-red-200 bg-red-100/60 px-2 font-medium text-red-700 hover:bg-red-100 dark:border-red-800/50 dark:bg-red-900/30 dark:text-red-300 dark:hover:bg-red-900/40"
                                          aria-label={t('Report this error')}
                                        >
                                          <Flag
                                            className="size-3"
                                            strokeWidth={2.2}
                                            aria-hidden="true"
                                          />
                                          {t('Report error')}
                                        </button>
                                      </div>
                                    ) : null}
                                  </div>
                                ) : null}
                                {showVisionModelSettings || showCodexSettings ? (
                                  <div>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        openSettingsToPanel(
                                          showVisionModelSettings ? 'model' : 'agent'
                                        )
                                      }
                                      className="inline-flex h-6 items-center rounded-md border border-red-200 bg-red-100/60 px-2 font-medium text-red-700 hover:bg-red-100 dark:border-red-800/50 dark:bg-red-900/30 dark:text-red-300 dark:hover:bg-red-900/40"
                                    >
                                      {showVisionModelSettings
                                        ? t('Model settings')
                                        : t('Agent settings')}
                                    </button>
                                  </div>
                                ) : null}
                              </>,
                              onDismiss,
                              t('Dismiss error')
                            )
                          : null}
                      </>
                    )}
                  </DismissibleConversationError>
                ) : null}

                {settingsLoaded ? (
                  <SubagentAvailabilityNotice
                    unavailable={subagentUnavailable}
                    onTurnOnDelegation={() => setAgentControlsOpenRequest((request) => request + 1)}
                    onOpenSettings={openSettings}
                  />
                ) : null}

                {activeSession && delegatedQuestion ? (
                  <WorkspaceDelegatedQuestionCard
                    key={JSON.stringify([
                      activeSession.projectId,
                      activeSession.id,
                      delegatedQuestion.requestId,
                      delegatedQuestion.sourceFrameId,
                      delegatedQuestion.sourceMessageBranchId,
                      delegatedQuestion.rootBranchId
                    ])}
                    projectId={activeSession.projectId}
                    sessionId={activeSession.id}
                    request={delegatedQuestion}
                    onRespond={onRespondToElicitation}
                  />
                ) : null}

                {/* Delegated permission cards stay in the transcript; the root card owns the
                    resizable composer surface below. Side chat hides both main interaction lanes. */}
                {!isImported && pendingPermissions.some((request) => request.delegated) ? (
                  <PermissionApprovalControls
                    requests={pendingPermissions.filter((request) => request.delegated)}
                    onRespond={onRespondToPermission}
                    disabled={isStopping}
                    notebookLookup={
                      activeSession
                        ? {
                            sessionId: activeSession.id,
                            workspaceCwd: activeSession.cwd ?? '',
                            projectId: activeSession.projectId
                          }
                        : undefined
                    }
                  />
                ) : null}

                {activeSession && specialistUnavailable ? (
                  <ErrorNotice
                    role="status"
                    aria-live="polite"
                    data-testid="specialist-unavailable-notice"
                    className="mb-3"
                    title={t('This Specialist is no longer available')}
                    description={`${t('Choose another Specialist before sending a message.')} ${t('Your draft is preserved.')}`}
                    primaryButton={{
                      label: t('Choose Specialist'),
                      onClick: () => setAgentControlsOpenRequest((request) => request + 1)
                    }}
                  />
                ) : null}

                {/* The expanded ledger opens above the strip; the strip (Notebook entry, chip,
                    message queue) stays in place. */}
                {backgroundTasksExpanded && activeSession ? (
                  <SessionBackgroundActivity
                    sessionId={activeSession.id}
                    projectId={activeSession.projectId}
                    notebook={notebookReference}
                    runs={backgroundTasks.runs}
                    jobs={backgroundTasks.jobs}
                    deliveries={backgroundTasks.deliveries}
                    now={backgroundTasks.now}
                    onOpenNotebook={onOpenNotebook}
                    onOpenComputeJob={onOpenJob ?? ((job) => onOpenJobList(job.session_id))}
                    onOpenJobList={onOpenJobList}
                  />
                ) : null}

                {/* Keep guidance above this joined strip/composer dock: the negative margin below
                    tucks the strip behind the composer, so a notice between them would overlap.
                    Switching between a compact job bar and Notebook chrome remounts this layer so a
                    Notebook that becomes available after jobs still receives its entrance animation. */}
                {notebookReference ||
                messageQueue.items.length > 0 ||
                backgroundTasksVisible ||
                hasSubagents ||
                hasBookmarkEntry ||
                (activeBranchPlan ? isPlanProgressVisible(activeBranchPlan) : false) ? (
                  <div
                    aria-hidden={ordinaryComposerBlocked || undefined}
                    inert={ordinaryComposerBlocked || undefined}
                    key={
                      notebookReference
                        ? `notebook-${notebookReference.sessionId}`
                        : messageQueue.items.length > 0
                          ? 'message-queue'
                          : 'jobs'
                    }
                    className={cn(
                      'flex px-2',
                      notebookReference || messageQueue.items.length > 0 || hasBookmarkEntry
                        ? 'relative -mb-8 min-h-[68px] items-start rounded-2xl bg-bg-200 pt-1 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-200 motion-safe:ease-out'
                        : 'mb-2 min-h-9 items-center rounded-lg border border-border-200 bg-bg-000 shadow-card',
                      ordinaryComposerBlocked && 'invisible pointer-events-none'
                    )}
                  >
                    {activeSession &&
                    activeBranchPlan &&
                    isPlanProgressVisible(activeBranchPlan) ? (
                      <PlanProgressChip
                        projection={activeBranchPlan}
                        onOpen={() => {
                          usePreviewWorkbenchStore
                            .getState()
                            .upsertAndActivateItem(
                              createSessionPlanPreviewItem(
                                activeSession.id,
                                activeSession.projectId,
                                activeBranchPlan.artifactVersionId
                              )
                            )
                        }}
                      />
                    ) : null}
                    <SubagentsBar session={activeSession} permissions={pendingPermissions} />
                    {activeSession ? <BookmarksPopover /> : null}
                    {notebookReference ? (
                      <button
                        type="button"
                        className="flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2 text-[12px] font-normal text-text-100 transition-colors duration-200 ease-out hover:bg-bg-300 hover:text-text-000"
                        aria-label={t('Open notebook')}
                        aria-controls="right-panel"
                        onClick={() => onOpenNotebook(notebookReference)}
                      >
                        <BookOpen className="size-3.5" strokeWidth={2} aria-hidden="true" />
                        {t('Notebook')}
                      </button>
                    ) : null}
                    <div className="flex-1" />
                    {backgroundTasksVisible && activeSession ? (
                      <BackgroundTasksChip
                        summary={backgroundTasks.summary}
                        now={backgroundTasks.now}
                        expanded={backgroundTasksExpanded}
                        onToggle={() => setBackgroundTasksExpanded((expanded) => !expanded)}
                      />
                    ) : null}
                    <ComposerMessageQueueTrigger
                      items={messageQueue.items}
                      expanded={messageQueueExpanded}
                      onExpandedChange={setMessageQueueExpanded}
                    />
                  </div>
                ) : null}

                <div className="relative">
                  <div
                    aria-hidden="true"
                    data-testid="composer-card-backdrop"
                    className={cn(
                      'relative -mb-8 rounded-2xl bg-bg-200 pb-8',
                      isNewConversation && 'hidden',
                      (packageLocked ||
                        hasPendingPermission ||
                        pendingElicitation ||
                        pendingPlan ||
                        specialistUnavailable) &&
                        'hidden'
                    )}
                  />

                  {/* Reconfigure failure banner: shown directly above the composer when a pre-send
                      specialist reconfigure failed. Draft is preserved; three recovery actions. */}
                  {reconfigureError ? (
                    <div className="relative z-10 mb-2" data-testid="reconfigure-error-banner">
                      <ErrorNotice
                        role="alert"
                        title={
                          reconfigureError.committed
                            ? t('Specialist switch is pending for {{name}}', {
                                name: reconfigureError.specialistName
                              })
                            : t('Could not switch to {{name}}', {
                                name: reconfigureError.specialistName
                              })
                        }
                        description={
                          reconfigureError.committed
                            ? t(
                                'The selection is saved, but the Agent runtime has not applied it yet. Your draft and queued messages are preserved.'
                              )
                            : t(
                                'The agent session could not be reconfigured. Your draft has been preserved.'
                              )
                        }
                      >
                        <div className="flex flex-wrap gap-2">
                          <Button size="sm" variant="outline" onClick={onReconfigureRetry}>
                            {t('Retry')}
                          </Button>
                          <Button size="sm" variant="outline" onClick={onReconfigureChooseOther}>
                            {t('Choose another specialist')}
                          </Button>
                          <Button size="sm" variant="outline" onClick={onReconfigureUseNone}>
                            {t('Use None (Main Agent)')}
                          </Button>
                        </div>
                      </ErrorNotice>
                    </div>
                  ) : null}

                  {ordinaryComposerBlocked ? (
                    <div
                      data-testid="blocking-composer-overlay"
                      className="absolute inset-x-0 bottom-0 z-30"
                    >
                      {hasPendingPermission ? (
                        <ResizablePermissionComposer key={rootPermissionRequests[0]?.requestId}>
                          <PermissionApprovalControls
                            requests={rootPermissionRequests}
                            onRespond={onRespondToPermission}
                            embedded
                            notebookLookup={
                              activeSession
                                ? {
                                    sessionId: activeSession.id,
                                    workspaceCwd: activeSession.cwd ?? '',
                                    projectId: activeSession.projectId
                                  }
                                : undefined
                            }
                          />
                        </ResizablePermissionComposer>
                      ) : hasPendingCredential && pendingCredentialRequest ? (
                        <ResizableCredentialComposer key={pendingCredentialRequest.id}>
                          <ConnectorCredentialControls
                            request={pendingCredentialRequest}
                            embedded
                          />
                        </ResizableCredentialComposer>
                      ) : pendingElicitation ? (
                        <ResizableElicitationComposer
                          key={
                            pendingElicitationRequest?.requestId ?? pendingElicitationActivity?.id
                          }
                        >
                          <WorkspaceElicitationCard
                            elicitation={pendingElicitation}
                            request={pendingElicitationRequest}
                            embedded
                            onRespond={onRespondToElicitation}
                            editDraft={
                              pendingElicitationActivity
                                ? activeSession?.elicitationEditDrafts?.[
                                    pendingElicitationActivity.id
                                  ]
                                : undefined
                            }
                            onEditDraftChange={
                              activeSession &&
                              pendingElicitationActivity &&
                              pendingElicitationRequest
                                ? (draft) =>
                                    setElicitationEditDraft(
                                      activeSession.id,
                                      pendingElicitationActivity.id,
                                      pendingElicitationRequest.requestId,
                                      draft
                                    )
                                : undefined
                            }
                            onDraftChange={(answers: ElicitationAnswer[]) => {
                              if (!activeSession || !pendingElicitationActivity) return
                              setElicitationDraftAnswers(
                                activeSession.id,
                                pendingElicitationActivity.id,
                                answers
                              )
                            }}
                          />
                        </ResizableElicitationComposer>
                      ) : pendingPlan ? (
                        <ResizablePlanComposer key={activePendingPlanKey}>
                          {(expanded) => (
                            <WorkspacePlanCard
                              expanded={expanded}
                              embedded
                              enabled={canRespondToPlan}
                              projection={pendingPlan}
                              onOpen={openPendingPlan}
                              onRespond={(decision) => respondToPendingPlan({ decision })}
                              onSubmitResponse={(text) => respondToPendingPlan({ feedback: text })}
                              onResolved={resolvePendingPlan}
                            />
                          )}
                        </ResizablePlanComposer>
                      ) : null}
                    </div>
                  ) : null}

                  {/* The ordinary composer keeps this lane's geometry while a blocking interaction
                      overlays it, so panel entry/resize/exit never resizes the transcript viewport. */}
                  <TooltipProvider>
                    {packageLocked ? (
                      <section
                        className="relative z-10 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 py-4 text-muted-foreground"
                        aria-label={t('Session export in progress')}
                      >
                        <LockKeyhole className="size-4 shrink-0" aria-hidden="true" />
                        <p className="text-sm">
                          {packageOperation?.kind === 'fork'
                            ? t('Temporarily read-only during fork')
                            : t('Temporarily read-only during export')}
                        </p>
                      </section>
                    ) : activeSession?.packageOrigin ? (
                      <section
                        className="relative z-10 rounded-xl border border-border bg-muted/50 px-4 py-3"
                        aria-label={t('Imported research history')}
                      >
                        <p className="text-sm font-medium text-foreground">
                          {t('Imported research history')}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {t('Imported on {{date}}', {
                            date: new Date(activeSession.packageOrigin.importedAt).toLocaleString()
                          })}
                        </p>
                        <p className="mt-1 text-xs leading-5 text-muted-foreground">
                          {t(
                            'Read-only. Browse the conversation, files and recorded results. Code execution and continuation are disabled.'
                          )}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          {sessionForkAvailable() ? (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                void forkSession(activeSession)
                              }}
                            >
                              <GitBranch className="size-4" aria-hidden="true" />
                              {t('Fork to continue')}
                            </Button>
                          ) : null}
                          <Button
                            variant="outline"
                            size="sm"
                            aria-controls="right-panel"
                            onClick={() => activateSessionReplay(activeSession)}
                          >
                            <Play className="size-4" aria-hidden="true" />
                            {t('Research replay')}
                          </Button>
                          <SessionDiscussionButton
                            key={activeSession.id}
                            projectId={activeSession.projectId}
                            sessionId={activeSession.id}
                          />
                        </div>
                        <details className="mt-2 text-xs leading-5 text-muted-foreground">
                          <summary className="cursor-pointer">{t('Package source')}</summary>
                          <dl className="mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
                            <dt>{t('Source project')}</dt>
                            <dd className="break-all font-mono">
                              {activeSession.packageOrigin.sourceProjectId}
                            </dd>
                            <dt>{t('Source Session')}</dt>
                            <dd className="break-all font-mono">
                              {activeSession.packageOrigin.sourceSessionId}
                            </dd>
                          </dl>
                          <p className="mt-1">
                            {t(
                              'Original evidence is retained separately; local references and evidence hashes are derived during import.'
                            )}
                          </p>
                        </details>
                        {activeSession.packageOrigin.excludedFiles?.length ? (
                          <details className="mt-2 text-xs text-muted-foreground">
                            <summary className="cursor-pointer">
                              {t('Not included in this package')}
                            </summary>
                            <ul className="mt-1 max-h-36 list-disc overflow-y-auto pl-4">
                              {[
                                ...new Set(
                                  activeSession.packageOrigin.excludedFiles.map(
                                    (file) => file.filename
                                  )
                                )
                              ].map((filename) => (
                                <li key={filename}>{filename}</li>
                              ))}
                            </ul>
                          </details>
                        ) : null}
                      </section>
                    ) : (
                      <>
                        {isNewConversation ? <NewConversationIntro /> : null}
                        <form
                          ref={composerFormRef}
                          aria-hidden={ordinaryComposerBlocked || undefined}
                          data-testid="ordinary-composer-form"
                          inert={ordinaryComposerBlocked || undefined}
                          className={cn(
                            'relative z-10 flex flex-col gap-2 rounded-2xl border border-border-200 bg-bg-000 px-3 py-2',
                            isNewConversation &&
                              'shadow-[0_1px_2px_rgba(17,18,20,0.04),0_20px_48px_-32px_rgba(17,18,20,0.22)]',
                            ordinaryComposerBlocked && 'invisible pointer-events-none'
                          )}
                          data-specialist-color={specialistComposerColor}
                          onSubmit={(event) => event.preventDefault()}
                          // Both drop hooks own the same capture-phase props, so compose them instead
                          // of spreading one over the other: each handler ignores foreign transfers and
                          // only the matching lane acts, keeping annotation drops and file mentions alive.
                          onDragOverCapture={(event) => {
                            annotationDrop.props.onDragOverCapture(event)
                            fileMentionDrop.props.onDragOverCapture(event)
                          }}
                          onDragLeaveCapture={(event) => {
                            annotationDrop.props.onDragLeaveCapture(event)
                            fileMentionDrop.props.onDragLeaveCapture(event)
                          }}
                          onDropCapture={(event) => {
                            annotationDrop.props.onDropCapture(event)
                            fileMentionDrop.props.onDropCapture(event)
                          }}
                        >
                          {annotationDrop.over ? (
                            <div className="rounded-md border border-primary px-2 py-1 text-xs text-text-200">
                              {t('Add to main conversation')}
                            </div>
                          ) : null}
                          {annotationDrop.error ? (
                            <p role="alert" className="text-xs text-danger-000">
                              {t(
                                'Could not move this annotation. It may have changed or the target is full.'
                              )}
                            </p>
                          ) : null}
                          {fileMentionDrop.over ? (
                            <div className="rounded-md border border-primary px-2 py-1 text-xs text-text-200">
                              {t('Drop to mention in chat')}
                            </div>
                          ) : null}
                          {fileMentionDrop.error ? (
                            <p role="alert" className="text-xs text-danger-000">
                              {t('Could not resolve file version.')}
                            </p>
                          ) : null}
                          {specialistComposerColor && selectedSpecialist ? (
                            <span
                              key={selectedSpecialist.id}
                              className="composer-specialist-color-in"
                              style={{ borderColor: specialistComposerColor }}
                              aria-hidden="true"
                            />
                          ) : null}
                          {annotations.some((annotation) => replayAnnotationTarget(annotation)) ||
                          activeSession?.runtimeContext?.sessionContext?.bindings.length ||
                          pdfContext.bindings.length > 0 ||
                          pdfContext.automaticAttachmentCount > 0 ? (
                            <div
                              className="-mx-3 -mt-2 overflow-hidden rounded-t-2xl"
                              data-testid="composer-context-header"
                            >
                              <AnnotationDraftCards
                                annotations={annotations.filter((annotation) =>
                                  replayAnnotationTarget(annotation)
                                )}
                                disabled={!canEditDraft || pdfContext.isPending}
                                onReveal={requestAnnotationReveal}
                                onUpdateNote={onUpdateAnnotationNote}
                                onRemove={onRemoveAnnotation}
                              />
                              {activeSession &&
                              !annotations.some((annotation) =>
                                replayAnnotationTarget(annotation)
                              ) ? (
                                <SessionDiscussionSource
                                  key={activeSession.id}
                                  projectId={activeSession.projectId}
                                  sessionId={activeSession.id}
                                  context={activeSession.runtimeContext}
                                />
                              ) : null}
                              {pdfContext.bindings.length > 0 ? (
                                <div
                                  data-testid="pdf-context-bar"
                                  className={composerContextRowClassName}
                                >
                                  {activeSession ? (
                                    <ReadingContextPicker
                                      projectId={activeSession.projectId}
                                      linkedSources={pdfContext.bindings.flatMap((binding) =>
                                        'sourceKind' in binding
                                          ? [
                                              {
                                                sourceKind: binding.sourceKind,
                                                sourceFileId: binding.sourceFileId,
                                                sourceVersionId: binding.sourceVersionId
                                              }
                                            ]
                                          : []
                                      )}
                                      atLimit={
                                        pdfContext.bindings.length >= MAX_SESSION_PDF_CONTEXTS
                                      }
                                      onSelect={linkReadingContext}
                                    >
                                      <button
                                        type="button"
                                        disabled={pdfContext.isPending}
                                        aria-label={t('Choose PDFs for Reading')}
                                        className={cn(
                                          'flex h-7 shrink-0 items-center gap-1 rounded-lg px-1.5 text-[12px] font-medium leading-4 text-text-000 hover:bg-bg-200 active:translate-y-px focus-visible:keyboard-focus motion-reduce:active:translate-y-0',
                                          composerInteractiveTransitionClassName
                                        )}
                                      >
                                        <BookOpen
                                          className="size-4 shrink-0 text-primary"
                                          strokeWidth={2}
                                          aria-hidden="true"
                                        />
                                        {t('Reading')}
                                        <ChevronDown
                                          className="size-3 shrink-0 text-text-300"
                                          strokeWidth={2}
                                          aria-hidden="true"
                                        />
                                      </button>
                                    </ReadingContextPicker>
                                  ) : (
                                    <div className="flex h-7 shrink-0 items-center gap-1 px-1.5">
                                      <BookOpen
                                        className="size-4 shrink-0 text-primary"
                                        strokeWidth={2}
                                        aria-hidden="true"
                                      />
                                      <span className="shrink-0 text-[12px] font-medium leading-4 text-text-000">
                                        {t('Reading')}
                                      </span>
                                    </div>
                                  )}
                                  <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
                                    <TooltipProvider>
                                      {pdfContext.bindings.map((binding) => {
                                        const pending =
                                          pdfContext.pendingBindingId === binding.bindingId
                                        return (
                                          <span
                                            key={binding.bindingId}
                                            className="flex min-w-0 max-w-56 shrink items-center rounded-lg bg-bg-200 text-text-100"
                                          >
                                            <Tooltip>
                                              <TooltipTrigger asChild>
                                                <button
                                                  type="button"
                                                  className={cn(
                                                    'flex min-w-0 flex-1 items-center gap-1.5 rounded-l-lg px-2 py-1 text-left hover:bg-bg-300 hover:text-text-000 active:translate-y-px focus-visible:keyboard-focus focus-visible:-outline-offset-2 motion-reduce:active:translate-y-0',
                                                    composerInteractiveTransitionClassName
                                                  )}
                                                  aria-label={t('Open PDF context {{name}}', {
                                                    name: binding.name
                                                  })}
                                                  onClick={() =>
                                                    openReadingContext(binding.bindingId)
                                                  }
                                                >
                                                  <FileTypeIcon
                                                    name={binding.name}
                                                    mimeType="application/pdf"
                                                    className="size-4 rounded-none border-0 bg-transparent p-0"
                                                  />
                                                  <ExtensionPreservingFileName
                                                    name={binding.name}
                                                    className="min-w-0 text-[12px] font-medium leading-4"
                                                  />
                                                </button>
                                              </TooltipTrigger>
                                              <TooltipContent side="top">
                                                {t(
                                                  'Linked to this conversation. The Agent reads only the pages needed for your question.'
                                                )}
                                              </TooltipContent>
                                            </Tooltip>
                                            <Tooltip>
                                              <TooltipTrigger asChild>
                                                <button
                                                  type="button"
                                                  className={cn(
                                                    attachmentRemoveButtonClassName,
                                                    'focus-visible:-outline-offset-2'
                                                  )}
                                                  disabled={pending || pdfContext.isPending}
                                                  aria-label={t('Remove PDF context {{name}}', {
                                                    name: binding.name
                                                  })}
                                                  onClick={() =>
                                                    unlinkReadingContext(binding.bindingId)
                                                  }
                                                >
                                                  {pending ? (
                                                    <Loader2
                                                      className="size-3.5 animate-spin"
                                                      strokeWidth={2}
                                                      aria-hidden="true"
                                                    />
                                                  ) : (
                                                    <X
                                                      className="size-3.5"
                                                      strokeWidth={2.2}
                                                      aria-hidden="true"
                                                    />
                                                  )}
                                                </button>
                                              </TooltipTrigger>
                                              <TooltipContent side="top">
                                                {t('Remove PDF context {{name}}', {
                                                  name: binding.name
                                                })}
                                              </TooltipContent>
                                            </Tooltip>
                                          </span>
                                        )
                                      })}
                                    </TooltipProvider>
                                  </div>
                                </div>
                              ) : null}
                              {pdfContext.automaticAttachmentCount > 0 ? (
                                <div
                                  data-testid="automatic-reading-suggestion"
                                  className={composerContextRowClassName}
                                >
                                  <div className="flex h-7 shrink-0 items-center gap-1 px-1.5">
                                    <BookOpen
                                      className="size-4 shrink-0 text-primary"
                                      strokeWidth={2}
                                      aria-hidden="true"
                                    />
                                    <span className="text-[12px] font-medium leading-4 text-text-000">
                                      {t('Reading')}
                                    </span>
                                  </div>
                                  <TooltipProvider>
                                    <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
                                      {pdfContext.automaticAttachments.map((attachment) => (
                                        <Tooltip key={attachment.id}>
                                          <TooltipTrigger asChild>
                                            <span
                                              tabIndex={0}
                                              className="flex min-w-0 max-w-56 shrink-0 items-center gap-1.5 rounded-lg bg-bg-200 px-2 py-1 text-text-300 focus-visible:keyboard-focus"
                                            >
                                              <FileTypeIcon
                                                name={attachment.name}
                                                mimeType="application/pdf"
                                                className="size-4 rounded-none border-0 bg-transparent p-0"
                                              />
                                              <ExtensionPreservingFileName
                                                name={attachment.name}
                                                className="min-w-0 text-[12px] font-medium leading-4"
                                              />
                                            </span>
                                          </TooltipTrigger>
                                          <TooltipContent side="top">
                                            {attachment.name}
                                            <p>
                                              {pdfContext.isPending
                                                ? t('Linking PDFs…')
                                                : t('{{count}} PDFs will be linked when sent', {
                                                    count: pdfContext.automaticAttachmentCount,
                                                    defaultValue_one:
                                                      '{{count}} PDF will be linked when sent'
                                                  })}
                                            </p>
                                          </TooltipContent>
                                        </Tooltip>
                                      ))}
                                    </div>
                                  </TooltipProvider>
                                  <span
                                    role="status"
                                    className="flex shrink-0 items-center gap-1.5 px-1 text-xs leading-4 text-text-300"
                                  >
                                    {pdfContext.isPending ? (
                                      <Loader2
                                        className="size-3 animate-spin motion-reduce:animate-none"
                                        aria-hidden="true"
                                      />
                                    ) : null}
                                    {pdfContext.isPending ? t('Linking PDFs…') : t('Link on send')}
                                  </span>
                                  <TooltipProvider>
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <button
                                          type="button"
                                          aria-label={t('Keep as attachments')}
                                          disabled={pdfContext.isPending}
                                          onClick={dismissAutomaticReading}
                                          className={cn(
                                            'relative flex size-7 shrink-0 items-center justify-center rounded-lg text-text-300 before:absolute before:-inset-2 hover:bg-bg-200 hover:text-text-000 active:translate-y-px focus-visible:keyboard-focus motion-reduce:active:translate-y-0',
                                            composerInteractiveTransitionClassName
                                          )}
                                        >
                                          <X
                                            className="size-3.5"
                                            strokeWidth={2.2}
                                            aria-hidden="true"
                                          />
                                        </button>
                                      </TooltipTrigger>
                                      <TooltipContent side="top">
                                        {t('Keep as attachments')}
                                      </TooltipContent>
                                    </Tooltip>
                                  </TooltipProvider>
                                </div>
                              ) : null}
                            </div>
                          ) : null}
                          {goalModeEnabled ? (
                            <GoalModePanel
                              open={goalPanelOpen}
                              goal={activeGoal}
                              draft={goalDraft}
                              disabled={!canEditDraft}
                              onChange={setGoalDraft}
                              onBlur={persistGoalDraft}
                              onClose={() => setGoalPanelOpen(false)}
                              onRemove={removeGoal}
                              onComplete={completeGoal}
                            />
                          ) : null}
                          <ComposerMessageQueueContent
                            {...messageQueue}
                            expanded={messageQueueExpanded}
                          />
                          {isWslSetupDraft || activeSession?.wslSetup === true ? (
                            <div
                              className="flex items-center justify-between gap-3 rounded-lg border border-status-info-accent/30 bg-status-info-surface px-3 py-2 text-xs text-status-info-foreground"
                              data-testid="wsl-setup-conversation-actions"
                            >
                              <span>
                                {isWslSetupDraft
                                  ? t(
                                      'This draft will open a guided WSL2 setup conversation. Review the diagnostics, then send it.'
                                    )
                                  : t('This is a guided WSL2 setup conversation.')}
                              </span>
                              <div className="flex shrink-0 items-center gap-2">
                                {isWslSetupDraft ? (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={discardWslSetupDraft}
                                  >
                                    {t('Discard setup draft')}
                                  </Button>
                                ) : null}
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() =>
                                    useSettingsStore.getState().openSettingsToPanel('runtimes')
                                  }
                                >
                                  {t('Check and activate in Settings')}
                                </Button>
                              </div>
                            </div>
                          ) : null}
                          {composer.view.queuedEdit ? (
                            <div className="flex items-center justify-between gap-2 text-xs text-text-300">
                              <span>
                                {composer.view.queuedEdit.revisionMessageId
                                  ? t('Editing a historical revision')
                                  : t('Editing a queued message')}
                              </span>
                              <button
                                type="button"
                                onClick={composer.actions.cancelQueuedEdit}
                                className="rounded px-2 py-1 hover:bg-bg-200 focus-visible:keyboard-focus"
                                disabled={!canEditDraft}
                              >
                                {t('Exit queued editing')}
                              </button>
                            </div>
                          ) : null}
                          <AnnotationTransferSource
                            sourceId={annotationSourceId}
                            projectId={activeSession?.projectId ?? ''}
                            parentSessionId={activeSession?.id ?? ''}
                            annotations={annotations}
                            disabled={Boolean(openSideChatReason)}
                            onRemove={onRemoveAnnotation}
                          >
                            <AnnotationDraftCards
                              annotations={annotations.filter(
                                (annotation) => !replayAnnotationTarget(annotation)
                              )}
                              disabled={!canEditDraft}
                              onReveal={requestAnnotationReveal}
                              onUpdateNote={(id, note) => {
                                const error = onUpdateAnnotationNote(id, note)
                                if (error) onSetComposerError(annotationValidationMessage(error, t))
                                else onSetComposerError(null)
                                return error
                              }}
                              onRemove={(id) => {
                                onRemoveAnnotation(id)
                                const validation = validateAnnotations(
                                  annotations.filter((annotation) => annotation.id !== id),
                                  docToText(draftDoc)
                                )
                                onSetComposerError(
                                  validation ? annotationValidationMessage(validation, t) : null
                                )
                              }}
                            />
                          </AnnotationTransferSource>
                          <div className="flex flex-col gap-2">
                            {attachments.length > 0 || attachmentTransfers.length > 0 ? (
                              <div className="flex max-h-[92px] flex-wrap gap-2 overflow-y-auto border-b border-border-200 pb-2">
                                {/* Composer attachments remain removable until the prompt is submitted. */}
                                {attachments.map((attachment) => {
                                  const attachmentName = attachment.originalName || attachment.name
                                  const pastedText = pastedTextByAttachmentId.get(attachment.id)

                                  return (
                                    <div
                                      key={attachment.id}
                                      id={
                                        pastedText
                                          ? pastedTextAttachmentDomId(pastedText.id)
                                          : undefined
                                      }
                                      data-pasted-text-attachment={pastedText ? 'true' : undefined}
                                      data-state={pastedText ? 'success' : undefined}
                                      className={attachmentChipClassName}
                                    >
                                      <FileTypeIcon
                                        name={attachmentName}
                                        mimeType={attachment.mimeType}
                                      />
                                      {pastedText ? (
                                        <button
                                          type="button"
                                          className={pastedTextRestoreButtonClassName}
                                          disabled={!canEditDraft}
                                          onClick={() => onRestorePastedText(pastedText.id)}
                                        >
                                          <span className="w-full truncate whitespace-nowrap text-[12px] leading-4">
                                            {pastedTextPreviewName(pastedText.text)}
                                          </span>
                                          <span className="flex items-center gap-0.5 whitespace-nowrap text-xs leading-3 text-text-300">
                                            {t('Show in text field')}
                                            <ChevronRight
                                              className="size-3 shrink-0"
                                              strokeWidth={2}
                                              aria-hidden="true"
                                            />
                                          </span>
                                        </button>
                                      ) : (
                                        <div className="min-w-0 flex-1">
                                          <ExtensionPreservingFileName
                                            name={attachmentName}
                                            className="text-[12px] leading-4"
                                          />
                                          <div className="truncate text-xs leading-3 text-text-300">
                                            {formatAttachmentSize(attachment.size)}
                                          </div>
                                        </div>
                                      )}
                                      <button
                                        type="button"
                                        className={attachmentRemoveButtonClassName}
                                        disabled={!canEditDraft}
                                        aria-label={t('Remove attachment {{name}}', {
                                          name: attachmentName
                                        })}
                                        onClick={() => handleRemoveAttachment(attachment)}
                                      >
                                        <X
                                          className="size-3.5"
                                          strokeWidth={2.2}
                                          aria-hidden="true"
                                        />
                                      </button>
                                    </div>
                                  )
                                })}
                                {attachmentTransfers.map((transfer) => {
                                  const percent =
                                    transfer.totalBytes === 0
                                      ? 100
                                      : Math.min(
                                          100,
                                          Math.round(
                                            (transfer.receivedBytes / transfer.totalBytes) * 100
                                          )
                                        )
                                  const statusLabel =
                                    transfer.status === 'queued'
                                      ? t('Queued')
                                      : transfer.status === 'cancelling'
                                        ? t('Cancelling…')
                                        : transfer.status === 'error'
                                          ? transfer.error || t('Upload failed')
                                          : t('{{percent}}% of {{size}}', {
                                              percent,
                                              size: formatAttachmentSize(transfer.totalBytes)
                                            })
                                  const pastedText = transfer.pastedTextId
                                    ? pastedTextById.get(transfer.pastedTextId)
                                    : undefined

                                  return (
                                    <div
                                      key={transfer.transferId}
                                      id={
                                        pastedText
                                          ? pastedTextAttachmentDomId(pastedText.id)
                                          : undefined
                                      }
                                      data-pasted-text-attachment={pastedText ? 'true' : undefined}
                                      data-state={pastedText ? transfer.status : undefined}
                                      className={attachmentChipClassName}
                                    >
                                      <FileTypeIcon
                                        name={transfer.name}
                                        mimeType={transfer.mimeType}
                                      />
                                      <div className="min-w-0 flex-1">
                                        {pastedText ? (
                                          <div className="truncate text-[12px] leading-4">
                                            {pastedTextPreviewName(pastedText.text)}
                                          </div>
                                        ) : (
                                          <ExtensionPreservingFileName
                                            name={transfer.name}
                                            className="text-[12px] leading-4"
                                          />
                                        )}
                                        <div
                                          className={`truncate text-xs leading-3 ${
                                            transfer.status === 'error'
                                              ? 'text-red-600'
                                              : 'text-text-300'
                                          }`}
                                          title={transfer.errorDetail ?? statusLabel}
                                        >
                                          {statusLabel}
                                        </div>
                                        {transfer.status === 'uploading' ? (
                                          <div
                                            className="mt-1 h-0.5 overflow-hidden rounded-full bg-bg-300"
                                            role="progressbar"
                                            aria-label={t('Uploading {{name}}', {
                                              name: transfer.name
                                            })}
                                            aria-valuemin={0}
                                            aria-valuemax={100}
                                            aria-valuenow={percent}
                                          >
                                            <div
                                              className="h-full rounded-full bg-primary transition-[width]"
                                              style={{ width: `${percent}%` }}
                                            />
                                          </div>
                                        ) : null}
                                      </div>
                                      {transfer.canRetry ? (
                                        <button
                                          type="button"
                                          className={attachmentRemoveButtonClassName}
                                          disabled={!canEditDraft}
                                          aria-label={t('Retry attachment {{name}}', {
                                            name: transfer.name
                                          })}
                                          onClick={() => onRetryAttachmentTransfer(transfer)}
                                        >
                                          <RotateCcw className="size-3.5" aria-hidden="true" />
                                        </button>
                                      ) : null}
                                      <button
                                        type="button"
                                        className={attachmentRemoveButtonClassName}
                                        disabled={!canEditDraft || transfer.status === 'cancelling'}
                                        aria-label={t(
                                          transfer.status === 'error'
                                            ? 'Remove failed attachment {{name}}'
                                            : 'Cancel attachment {{name}}',
                                          { name: transfer.name }
                                        )}
                                        onClick={() => handleCancelAttachmentTransfer(transfer)}
                                      >
                                        <X
                                          className="size-3.5"
                                          strokeWidth={2.2}
                                          aria-hidden="true"
                                        />
                                      </button>
                                    </div>
                                  )
                                })}
                              </div>
                            ) : null}

                            <div className="relative min-w-0 flex-1">
                              {/* Draft editing waits for persistence hydration to avoid targeting the wrong session. */}
                              <ComposerEditor
                                // Let the start composer grow with the draft so multi-line prompts stay
                                // readable; the page scrolls once the editor reaches its cap.
                                className={
                                  isNewConversation
                                    ? 'min-h-[96px] max-h-[240px] scrollbar-auto-hide'
                                    : undefined
                                }
                                doc={draftDoc}
                                onDocChange={onValidatedDraftDocChange}
                                onSubmit={handleSubmit}
                                onPaste={handleMessageDraftPaste}
                                onLongTextPaste={onStagePastedText}
                                onLocatePastedText={handleLocatePastedText}
                                onUndo={onUndo}
                                onRedo={onRedo}
                                disabled={!canEditDraft}
                                placeholder={
                                  isNewConversation
                                    ? t(
                                        'Describe your research question, or add data, papers, and methods.'
                                      )
                                    : t(
                                        'Ask anything — / skills · @ files · # sessions · {{shortcut}} search · ↑↓ history',
                                        {
                                          shortcut: globalSearchShortcut
                                        }
                                      )
                                }
                                ariaLabel={t('Ask anything')}
                                allowedSkillIds={allowedSkillIds}
                                onSelectWslSetup={() => void handleWslSetupCommand()}
                                isHistoryBrowsing={isHistoryBrowsing}
                                historyStatus={historyStatus}
                                onNavigateHistory={onNavigateHistory}
                                mentionPreviewContext={
                                  activeSession
                                    ? {
                                        sessionId: activeSession.id,
                                        projectId: activeSession.projectId
                                      }
                                    : undefined
                                }
                                focusRequest={composerFocusKey}
                                restoreFocusRequest={composerRestoreFocusRequest}
                                caretRequest={ordinaryComposerBlocked ? undefined : caretRequest}
                                skillPickerRequest={skillPickerRequest}
                              />
                              <SomaResearchDataPicker
                                key={connectorPickerOpen ? 'open' : 'closed'}
                                open={connectorPickerOpen}
                                initialQuery={connectorPickerQuery}
                                anchorRef={databasePickerTriggerRef}
                                onUseResearchContext={insertResearchContext}
                                onOpenChange={(open) => {
                                  setConnectorPickerOpen(open)
                                  if (!open) setConnectorPickerQuery('')
                                }}
                              />
                            </div>

                            <div className="@container/composer flex items-center gap-1">
                              {/* The + button owns research context only; Session actions live in the header. */}
                              <DropdownMenu
                                open={composerMenuOpen}
                                onOpenChange={setComposerMenuOpen}
                              >
                                <>
                                  <Tooltip>
                                    <DropdownMenuTrigger asChild>
                                      <button
                                        ref={composerPlusTriggerRef}
                                        type="button"
                                        disabled={isUploadingAttachments || !canEditDraft}
                                        className={composerIconButtonClassName}
                                        aria-label={t(
                                          'Add research context: skills, files, or project files'
                                        )}
                                        data-testid="composer-plus-trigger"
                                      >
                                        {/* Keep the tooltip trigger on the icon, not the menu
                                            trigger: two focus-opening primitives on the same button
                                            looped on mouse-open (React max update depth). */}
                                        <TooltipTrigger asChild>
                                          <span className="flex size-full items-center justify-center">
                                            <Plus
                                              className="size-4"
                                              strokeWidth={2}
                                              aria-hidden="true"
                                            />
                                          </span>
                                        </TooltipTrigger>
                                      </button>
                                    </DropdownMenuTrigger>
                                    <TooltipContent side="top">
                                      {t('Add research context: skills, files, or project files')}
                                    </TooltipContent>
                                  </Tooltip>
                                </>
                                <DropdownMenuContent
                                  side="top"
                                  align="start"
                                  sideOffset={8}
                                  collisionPadding={8}
                                  onCloseAutoFocus={(event) => {
                                    if (!suppressComposerMenuFocusReturnRef.current) return
                                    suppressComposerMenuFocusReturnRef.current = false
                                    event.preventDefault()
                                  }}
                                  className="max-h-[var(--radix-dropdown-menu-content-available-height)] w-56 overflow-y-auto overscroll-contain"
                                >
                                  <DropdownMenuLabel>{t('Research context')}</DropdownMenuLabel>
                                  {goalModeEnabled ? (
                                    <DropdownMenuItem
                                      data-testid="menu-goal-mode"
                                      disabled={!canEditDraft}
                                      onSelect={(event) => {
                                        event.preventDefault()
                                        setComposerMenuOpen(false)
                                        if (goalPanelOpen) setGoalPanelOpen(false)
                                        else openGoalPanel()
                                      }}
                                    >
                                      <ListChecks
                                        className="mr-2 size-4 text-text-300"
                                        aria-hidden="true"
                                      />
                                      <span className="flex-1">{t('Goal mode')}</span>
                                      {goalMode ? (
                                        <Check className="size-4 text-primary" aria-hidden="true" />
                                      ) : null}
                                    </DropdownMenuItem>
                                  ) : null}
                                  <DropdownMenuItem
                                    data-testid="menu-learn-as-skill"
                                    disabled={isSaveAsSkillDisabled}
                                    title={saveAsSkillDisabledReason}
                                    onSelect={() => onSaveAsSkill()}
                                  >
                                    {isSavingAsSkill ? (
                                      <Loader2
                                        className="mr-2 size-4 shrink-0 animate-spin text-text-300 motion-reduce:animate-none"
                                        aria-hidden="true"
                                      />
                                    ) : (
                                      <Lightbulb
                                        className="mr-2 size-4 shrink-0 text-text-300"
                                        aria-hidden="true"
                                      />
                                    )}
                                    <span className="flex-1">{t('Learn as skill')}</span>
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    data-testid="menu-add-skill"
                                    disabled={!canEditDraft}
                                    onSelect={() => {
                                      suppressComposerMenuFocusReturnRef.current = true
                                      setSkillPickerRequest((request) => (request ?? 0) + 1)
                                    }}
                                  >
                                    <BookMarked
                                      className="mr-2 size-4 text-text-300"
                                      aria-hidden="true"
                                    />
                                    <span className="flex-1">{t('Add skill')}</span>
                                    <span className="text-xs text-text-300">/</span>
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    data-testid="menu-research-data"
                                    disabled={!canEditDraft}
                                    onSelect={() => {
                                      suppressComposerMenuFocusReturnRef.current = true
                                      setConnectorPickerQuery('')
                                      setConnectorPickerOpen(true)
                                    }}
                                  >
                                    <Database
                                      className="mr-2 size-4 text-text-300"
                                      aria-hidden="true"
                                    />
                                    <span className="flex-1">{t('Research data')}</span>
                                  </DropdownMenuItem>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuLabel>{t('Files')}</DropdownMenuLabel>
                                  <>
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <DropdownMenuItem
                                          data-testid="menu-attach-files"
                                          disabled={!canEditDraft || isUploadingAttachments}
                                          onSelect={() => fileInputRef.current?.click()}
                                        >
                                          <FileText
                                            className="mr-2 size-4 text-text-300"
                                            aria-hidden="true"
                                          />
                                          <span className="flex-1">{t('Attach files')}</span>
                                          <CircleHelp
                                            className="size-3.5 text-text-300"
                                            aria-hidden="true"
                                          />
                                        </DropdownMenuItem>
                                      </TooltipTrigger>
                                      <TooltipContent
                                        side="right"
                                        className="max-w-[280px] px-3 py-2 leading-5 whitespace-normal"
                                        data-testid="attachment-limits"
                                      >
                                        {attachmentLimitsText(t)}
                                      </TooltipContent>
                                    </Tooltip>
                                  </>
                                  <div
                                    className={cn(
                                      'px-2 py-1.5 text-xs leading-4 text-text-300',
                                      canEditDraft && !isUploadingAttachments
                                        ? 'hidden [@media(pointer:coarse)]:block'
                                        : 'block'
                                    )}
                                    data-testid="attachment-limits-touch"
                                  >
                                    {attachmentLimitsText(t)}
                                  </div>
                                  <ComposerYourFilesMenu
                                    disabled={!canEditDraft || !window.api?.localFs}
                                    onInsertFileReference={handleInsertFileReference}
                                  />
                                  <DropdownMenuItem
                                    data-testid="menu-open-literature"
                                    disabled={!canEditDraft}
                                    onSelect={() =>
                                      useNavigationStore.getState().openLibrary('user', {
                                        section: 'library'
                                      })
                                    }
                                  >
                                    <BookOpen
                                      className="mr-2 size-4 text-text-300"
                                      aria-hidden="true"
                                    />
                                    <span className="flex-1">{t('Literature')}</span>
                                  </DropdownMenuItem>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem
                                    data-testid="menu-add-ssh-host"
                                    onSelect={() =>
                                      useSettingsStore.getState().openSettingsToAddComputeHost()
                                    }
                                  >
                                    <Server
                                      className="mr-2 size-4 text-text-300"
                                      aria-hidden="true"
                                    />
                                    <span className="flex-1">{t('Add remote SSH host')}</span>
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                              {goalModeEnabled && (goalMode || activeGoal) ? (
                                <div className="flex h-8 shrink-0 items-center rounded-full border border-primary/25 bg-primary/10 pl-2.5 text-xs font-medium text-primary">
                                  <button
                                    type="button"
                                    onClick={openGoalPanel}
                                    className="flex items-center gap-1 rounded-full py-1 pr-1"
                                    aria-label={t('Edit goal')}
                                    data-testid="composer-goal-mode-chip"
                                  >
                                    <ListChecks className="size-3.5" aria-hidden="true" />
                                    {activeGoal?.status === 'completed'
                                      ? t('Goal completed')
                                      : t('Goal mode')}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={removeGoal}
                                    className="flex size-6 items-center justify-center rounded-full text-primary/70 hover:bg-primary/10 hover:text-primary"
                                    aria-label={t('Turn off goal mode')}
                                  >
                                    <X className="size-3" aria-hidden="true" />
                                  </button>
                                </div>
                              ) : null}
                              {/* The native picker is hidden because the composer button carries the UI. */}
                              <input
                                ref={fileInputRef}
                                type="file"
                                multiple
                                className="hidden"
                                tabIndex={-1}
                                onChange={handleAttachmentInputChange}
                              />

                              <ComposerAgentControlsMenu
                                profile={permissionProfile}
                                profileState={permissionProfileState}
                                grants={permissionGrants}
                                autoReviewEnabled={autoReviewEnabled}
                                memoryEnabled={memoryEnabled}
                                delegationEnabled={delegationEnabled}
                                delegationPending={delegationPending}
                                delegationHasLiveAttempts={delegationHasLiveAttempts}
                                delegationDisabledReason={delegationDisabledReason}
                                memoryDisabledReason={memoryDisabledReason}
                                readOnly={
                                  !canChangeAgentControls || activeSession?.isPending === true
                                }
                                showPermissionProfile={false}
                                autoReviewReadOnly={!canChangeAutoReview}
                                memoryReadOnly={!canChangeMemory}
                                delegationReadOnly={!canChangeDelegation}
                                permissionProfileReadOnly={!canChangePermissionProfile}
                                grantActionsReadOnly={false}
                                autoReviewDisabled={!canEditDraft}
                                enabledComputeHosts={enabledComputeHosts}
                                selectedComputeHosts={selectedComputeHosts}
                                onComputeHostEnabledChange={onComputeHostEnabledChange}
                                onComputeHostSelectedChange={onComputeHostSelectedChange}
                                onProfileChange={onPermissionProfileChange}
                                onAutoReviewChange={onAutoReviewToggle}
                                onMemoryChange={onMemoryToggle}
                                onDelegationChange={onDelegationToggle}
                                onRevokeGrant={onRevokePermissionGrant}
                                onClearGrants={onClearPermissionGrants}
                                showSpecialist
                                specialistId={specialistId}
                                specialistUnavailable={specialistUnavailable}
                                specialistReadOnly={!canChangeSpecialist}
                                onSpecialistChange={onSpecialistChange}
                                showCompute={false}
                                openRequest={agentControlsOpenRequest}
                              />

                              {/* Compatibility indicator for an explicit user selection while a turn is
                            running. Approved SDK switches are represented by the durable lifecycle
                            row and never wait for another user message. */}
                              {specialistHasPendingSwitch ? (
                                <span
                                  className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-blue-500/25 bg-blue-500/10 px-2 py-0.5 text-xs italic text-blue-400"
                                  data-testid="specialist-pending-switch-chip"
                                  aria-label={t('Specialist switch pending')}
                                >
                                  {t('Switching in this turn')}
                                </span>
                              ) : null}

                              <button
                                type="button"
                                onClick={() =>
                                  setSkillPickerRequest((request) => (request ?? 0) + 1)
                                }
                                disabled={!canEditDraft}
                                className="flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs text-text-300 transition-colors hover:bg-bg-200 hover:text-text-100 disabled:pointer-events-none disabled:opacity-50"
                                aria-label={t('Choose skills')}
                                title={t('Skills')}
                                data-testid="composer-skill-trigger"
                              >
                                <BookMarked className="size-3.5" aria-hidden="true" />
                                <span className="hidden sm:inline">{t('Skills')}</span>
                              </button>

                              <button
                                ref={databasePickerTriggerRef}
                                type="button"
                                onClick={() => {
                                  if (!connectorPickerOpen) setConnectorPickerQuery('')
                                  setConnectorPickerOpen(!connectorPickerOpen)
                                }}
                                disabled={!canEditDraft}
                                className="flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs text-text-300 transition-colors hover:bg-bg-200 hover:text-text-100 disabled:pointer-events-none disabled:opacity-50"
                                aria-label={t('Choose research data')}
                                title={t('Data')}
                                data-testid="composer-plugin-trigger"
                              >
                                <Database className="size-3.5" aria-hidden="true" />
                                <span className="hidden sm:inline">{t('Data')}</span>
                              </button>

                              <ComposerSpecialistPicker
                                selectedId={specialistId}
                                readOnly={!canEditDraft || !canChangeSpecialist}
                                onChange={onSpecialistChange}
                              />

                              <ComposerPermissionModePicker
                                profile={permissionProfile}
                                profileState={permissionProfileState}
                                readOnly={!canChangePermissionProfile}
                                onChange={onPermissionProfileChange}
                              />

                              <div className="flex-1" />

                              {/* Context-window usage for the active session (renders nothing when the
                            framework doesn't report usage). Sits with the model it pertains to. */}
                              <ComposerContextUsage
                                contextUsage={contextUsage}
                                canCompact={canCompactContext}
                                compacting={activeSession?.compacting === true}
                                compactDisabledReason={compactContextDisabledReason}
                                onCompact={onCompactContext}
                              />

                              {/* Model/provider switcher; hides itself unless more than one is configured.
                            Grouped on the right with Send, mirroring the reference composer layout. */}
                              <ComposerModelPicker
                                configuration={modelConfiguration}
                                unavailable={modelUnavailable}
                                includeAllClaudeSubscriptions={activeSession !== undefined}
                                alwaysShow={activeSession === undefined}
                                accountRequired={accountRequired}
                                onRequestSignIn={() => ensureAuthenticated()}
                                onChange={changeModelConfiguration}
                              />

                              {rootTurnBusy ? (
                                // Running sessions expose cancel instead of send to prevent overlapping turns.
                                // Detached children can outlive a wait=false Main turn, so their durable
                                // running aggregate keeps the same root cascade reachable after Main settles.
                                // During a fix loop the main agent may be idle (the reviewer-review sub-phase runs
                                // in a separate ACP session), so fixLoopActive keeps the cancel affordance
                                // reachable across the whole loop, not just the agent-fix running turn.
                                <div
                                  data-testid="composer-running-control-slot"
                                  className="flex w-24 shrink-0 justify-end [@media(pointer:coarse)]:mx-3"
                                >
                                  <button
                                    type="button"
                                    onClick={handleSubmit}
                                    disabled={!canAttemptSend || submitMode !== 'queue'}
                                    className={composerIconButtonClassName}
                                    aria-label={t('Add message to queue')}
                                    data-testid="composer-queue-submit"
                                  >
                                    <ArrowUp
                                      className="size-4"
                                      strokeWidth={2.2}
                                      aria-hidden="true"
                                    />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={handleStop}
                                    disabled={isStopping || promptAdmissionPending}
                                    className={composerCancelButtonClassName}
                                    aria-label={
                                      isStopping
                                        ? t('Stopping run and subagents')
                                        : promptAdmissionPending
                                          ? t('Preparing run')
                                          : t('Cancel run')
                                    }
                                  >
                                    {isStopping || promptAdmissionPending ? (
                                      <Loader2
                                        className="size-3.5 animate-spin"
                                        strokeWidth={2.2}
                                        aria-hidden="true"
                                      />
                                    ) : (
                                      <Square
                                        className="size-3.5"
                                        strokeWidth={2.2}
                                        aria-hidden="true"
                                      />
                                    )}
                                  </button>
                                  {stopError ? (
                                    <span className="sr-only" role="alert">
                                      {stopError}
                                    </span>
                                  ) : null}
                                  <DropdownMenu>
                                    <>
                                      <Tooltip>
                                        <TooltipTrigger
                                          asChild
                                          onFocus={(event) => {
                                            if (
                                              !(event.target instanceof Element) ||
                                              !event.target.matches(':focus-visible')
                                            ) {
                                              event.preventDefault()
                                            }
                                          }}
                                        >
                                          <span className="inline-flex">
                                            <DropdownMenuTrigger asChild>
                                              <button
                                                type="button"
                                                className={composerIconButtonClassName}
                                                disabled={
                                                  !canOpenSideChat &&
                                                  !canStartSideChat &&
                                                  !canRetrySideChatHydration
                                                }
                                                aria-label={t('More send options')}
                                                data-testid="running-side-chat-menu-trigger"
                                              >
                                                <ChevronDown
                                                  className="size-3.5"
                                                  aria-hidden="true"
                                                />
                                              </button>
                                            </DropdownMenuTrigger>
                                          </span>
                                        </TooltipTrigger>
                                        <TooltipContent side="top">
                                          {sideChatDisabledReason ?? t('More send options')}
                                        </TooltipContent>
                                      </Tooltip>
                                    </>
                                    <DropdownMenuContent side="top" align="end" className="w-64">
                                      {sideChatMenuItems}
                                    </DropdownMenuContent>
                                  </DropdownMenu>
                                </div>
                              ) : (
                                <>
                                  <div
                                    role="group"
                                    aria-label={t('Send message options')}
                                    className={cn(
                                      'flex rounded-md bg-primary text-primary-foreground [@media(pointer:coarse)]:mx-3',
                                      !canAttemptSend && !canOpenSendOptions && 'opacity-50'
                                    )}
                                  >
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          size="icon"
                                          onClick={handleSubmit}
                                          disabled={!canAttemptSend}
                                          className={cn(
                                            composerSplitSendPrimaryButtonClassName,
                                            canOpenSendOptions && 'disabled:opacity-50'
                                          )}
                                          aria-label={t('Send message')}
                                          data-testid="composer-send"
                                        >
                                          <ArrowUp
                                            className="size-4"
                                            strokeWidth={2.2}
                                            aria-hidden="true"
                                          />
                                        </Button>
                                      </TooltipTrigger>
                                      <TooltipContent side="top">
                                        {t('Send message')}
                                      </TooltipContent>
                                    </Tooltip>
                                    <DropdownMenu>
                                      <Tooltip>
                                        {/* Same focus guard as the + trigger: a dropdown close returns
                                      programmatic focus, which must not re-open the tooltip. */}
                                        <TooltipTrigger
                                          asChild
                                          onFocus={(event) => {
                                            if (!event.currentTarget.matches(':focus-visible')) {
                                              event.preventDefault()
                                            }
                                          }}
                                        >
                                          <DropdownMenuTrigger asChild>
                                            <Button
                                              type="button"
                                              variant="ghost"
                                              size="icon"
                                              disabled={!canOpenSendOptions}
                                              className={cn(
                                                composerSplitSendMenuButtonClassName,
                                                effectiveCanSend && 'disabled:opacity-50'
                                              )}
                                              aria-label={t('More send options')}
                                              aria-haspopup="menu"
                                              data-testid="branch-send-menu-trigger"
                                            >
                                              <ChevronDown
                                                className="size-3.5"
                                                strokeWidth={2.2}
                                                aria-hidden="true"
                                              />
                                            </Button>
                                          </DropdownMenuTrigger>
                                        </TooltipTrigger>
                                        <TooltipContent side="top">
                                          {t('More send options')}
                                        </TooltipContent>
                                      </Tooltip>
                                      <DropdownMenuContent side="top" align="end" className="w-56">
                                        <DropdownMenuItem
                                          data-testid="menu-plan-first"
                                          disabled={!canPlanFirst}
                                          onSelect={handlePlanFirst}
                                          className="whitespace-nowrap [@media(pointer:coarse)]:min-h-11"
                                        >
                                          <ListChecks
                                            className="mr-2 size-4 text-text-300"
                                            aria-hidden="true"
                                          />
                                          {t('Plan first')}
                                        </DropdownMenuItem>
                                        {sideChatMenuItems}
                                        <DropdownMenuItem
                                          data-testid="menu-branch-in-new-session"
                                          disabled={
                                            !effectiveCanSend ||
                                            !onBranchInNewSession ||
                                            !canBranchInNewSession
                                          }
                                          onSelect={handleBranchInNewSession}
                                          className="whitespace-nowrap [@media(pointer:coarse)]:min-h-11"
                                        >
                                          <GitBranch
                                            className="mr-2 size-4 text-text-300"
                                            aria-hidden="true"
                                          />
                                          {t('Branch in new session')}
                                        </DropdownMenuItem>
                                      </DropdownMenuContent>
                                    </DropdownMenu>
                                  </div>
                                </>
                              )}
                              {hasRunningSubagents && !rootTurnBusy ? (
                                <>
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <button
                                        type="button"
                                        onClick={handleStopSubagents}
                                        disabled={isStopping}
                                        className={composerCancelButtonClassName}
                                        aria-label={
                                          isStopping ? t('Stopping subagents') : t('Stop subagents')
                                        }
                                      >
                                        {isStopping ? (
                                          <Loader2
                                            className="size-3.5 animate-spin"
                                            aria-hidden="true"
                                          />
                                        ) : (
                                          <Square
                                            className="size-3.5"
                                            strokeWidth={2.2}
                                            aria-hidden="true"
                                          />
                                        )}
                                      </button>
                                    </TooltipTrigger>
                                    <TooltipContent>
                                      {isStopping ? t('Stopping subagents') : t('Stop subagents')}
                                    </TooltipContent>
                                  </Tooltip>
                                </>
                              ) : null}
                              {stopError ? (
                                <span
                                  className="max-w-48 whitespace-normal [overflow-wrap:anywhere] text-xs text-danger-000"
                                  role="alert"
                                  title={stopError}
                                >
                                  {stopError}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </form>
                      </>
                    )}
                  </TooltipProvider>
                </div>
              </div>
              {/* The start surface already exposes examples and a resource rail. Repeating
                  recommendations here adds another row that shifts that surface as the draft grows. */}
              {!isNewConversation ? (
                <ComposerResourceRecommendations
                  question={docToText(draftDoc)}
                  skills={catalogSkills}
                  connectors={catalogConnectors}
                  selectedSkillIds={docToSkillIds(draftDoc)}
                  disabled={!canEditDraft || ordinaryComposerBlocked}
                  onAddSkill={(skill) => {
                    onValidatedDraftDocChange(
                      appendComposerDoc(draftDoc, {
                        nodes: [
                          { type: 'text', text: ' ' },
                          { type: 'skill', id: skill.id, name: presentSkillName(skill) },
                          { type: 'text', text: ' ' }
                        ]
                      })
                    )
                    window.dispatchEvent(new CustomEvent(FOCUS_COMPOSER_EVENT))
                  }}
                  onOpenConnector={(connector) => {
                    setConnectorPickerQuery(presentConnectorName(connector))
                    setConnectorPickerOpen(true)
                  }}
                />
              ) : null}
              {isNewConversation ? (
                <div className="mt-7 w-full px-1 md:px-3">
                  <NewConversationStart
                    onStartRecommendation={canEditDraft ? startResearchRecommendation : undefined}
                    onSelectSpecialist={canEditDraft ? onSpecialistChange : undefined}
                    researchContext={projectName}
                  />
                </div>
              ) : null}
              {isNewConversation &&
              sessionImport?.canImport &&
              sessionImport.projectId &&
              sessionPackageImportAvailable() ? (
                <SessionPackageEntryRow projectId={sessionImport.projectId} compact />
              ) : null}
            </div>
          </div>
        </div>

        <ContextWindowDialog
          open={isContextWindowOpen}
          session={activeSession}
          contextUsage={contextUsage}
          onOpenChange={setIsContextWindowOpen}
        />
        <ProjectResourceLockDialog
          open={Boolean(resourceLockPreview)}
          projectId={resourceLockProjectId}
          preview={resourceLockPreview}
          onClose={() => setResourceLockPreview(undefined)}
          onCompleted={() => {
            onSetComposerError(null)
            if (activeSession) clearWorkspaceOperationError(activeSession.id)
          }}
        />
      </ProjectPackageDropZone>
    </ResizablePanel>
  )
}

export { ConversationPanel }
