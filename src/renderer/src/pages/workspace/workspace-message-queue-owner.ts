import type { WorkspaceAgentRuntime } from '@/lib/acp/useWorkspaceAgentRuntime'
import type { PermissionProfileId } from '../../../../shared/permission-profiles'
import type { MessageAttribution } from '../../../../shared/session-message-contract'
import type { SessionAgentConfiguration } from '../../../../shared/settings'
import type { SessionGoal } from '../../../../shared/session-goal'
import type { ChatSession } from '@/stores/session-store'
import type {
  MessageQueueEditIntent,
  MessageQueueError,
  MessageQueueItem,
  MessageQueuePhase
} from './composer-contract'

import type { ComposerSendSnapshot } from './composer-contract'

type MessageQueueAdmission = {
  session: ChatSession
  snapshot: ComposerSendSnapshot
  text: string
  forcedSkillIds: string[]
  goal?: SessionGoal
  permissionProfile: PermissionProfileId
  agentConfiguration: SessionAgentConfiguration
  specialistId: string | null | undefined
  revisionMessageId?: string
  deferredUntilReady?: boolean
}

type ApplicationMessageQueueAdmission = {
  session: ChatSession
  text: string
  messageId?: string
  attribution: Extract<MessageAttribution, { feature: 'compute' }>
}

type MessageQueueDispatch = {
  itemId: string
  settled: boolean
  completion: Promise<void>
}

type WorkspaceMessageQueueControllerOptions = {
  activeSession: ChatSession | undefined
  promptInFlightSessionIds: string[]
  sendPreparationInFlightSessionIds: string[]
  saveAsSkillInFlightSessionIds: string[]
  isSideChatOpen: (sessionId: string) => boolean
  composer: {
    setError: (error: string | null) => void
    restoreQueuedDraft: (snapshot: ComposerSendSnapshot) => boolean
    discardSnapshot: (snapshot: ComposerSendSnapshot) => void
  }
  runtime: Pick<WorkspaceAgentRuntime, 'sendMessage' | 'cancelRun'> &
    Partial<Pick<WorkspaceAgentRuntime, 'steerFollowUp' | 'resendEditedMessage'>>
  isBarrierInFlight: (sessionId: string) => boolean
  isPresentationRevealing: (sessionId: string) => boolean
  isSpecialistReady: (sessionId: string) => boolean
  isPersistenceBlocked: (sessionId: string) => boolean
  hasPendingPermissionRequest: (sessionId: string) => boolean
  isProjectActive?: (projectId: string) => boolean
  abortFixLoop: (request: { projectId: string; appSessionId: string }) => Promise<unknown>
  getSession: (sessionId: string) => ChatSession | undefined
  subscribeSessionChanges: (listener: () => void) => () => void
}

type MessageQueueSnapshot = {
  queues: Map<string, MessageQueueItem[]>
  announcement: string
}

type WorkspaceMessageQueueRuntimeOptions = Pick<
  WorkspaceMessageQueueControllerOptions,
  | 'promptInFlightSessionIds'
  | 'sendPreparationInFlightSessionIds'
  | 'saveAsSkillInFlightSessionIds'
  | 'runtime'
  | 'isBarrierInFlight'
  | 'isSpecialistReady'
  | 'isPersistenceBlocked'
  | 'isSideChatOpen'
  | 'hasPendingPermissionRequest'
  | 'isProjectActive'
  | 'abortFixLoop'
  | 'getSession'
  | 'subscribeSessionChanges'
>

class WorkspaceMessageQueueOwner {
  readonly queues = new Map<string, MessageQueueItem[]>()
  readonly dispatches = new Map<string, MessageQueueDispatch>()
  private readonly pendingBindingSessionIds = new Map<string, string>()
  private nextQueueId = 0
  private listeners = new Set<() => void>()
  private snapshot: MessageQueueSnapshot = { queues: new Map(), announcement: '' }
  private sessionSubscription:
    | {
        source: WorkspaceMessageQueueControllerOptions['subscribeSessionChanges']
        drain: () => void
        unsubscribe: () => void
      }
    | undefined
  private discardSnapshot:
    WorkspaceMessageQueueControllerOptions['composer']['discardSnapshot'] | undefined
  private runtimeOptions: WorkspaceMessageQueueRuntimeOptions | undefined
  private fallbackDrain: (() => void) | undefined

  subscribe = (onStoreChange: () => void): (() => void) => {
    this.listeners.add(onStoreChange)
    return (): void => {
      this.listeners.delete(onStoreChange)
    }
  }

  getSnapshot = (): MessageQueueSnapshot => this.snapshot

  requestDrain = (): void => (this.sessionSubscription?.drain ?? this.fallbackDrain)?.()

  setFallbackDrain(drain: (() => void) | undefined): void {
    this.fallbackDrain = drain
    if (!this.sessionSubscription) drain?.()
  }

  createQueueItemId(): string {
    this.nextQueueId += 1
    return `queued-message-${Date.now()}-${this.nextQueueId}`
  }

  itemsFor = (sessionId: string): MessageQueueItem[] => this.queues.get(sessionId) ?? []

  rememberPendingSession = (
    session: Pick<ChatSession, 'id' | 'isPending' | 'pendingBindingSessionId'>
  ): void => {
    if (!session.isPending || !session.pendingBindingSessionId) return
    this.pendingBindingSessionIds.set(session.id, session.pendingBindingSessionId)
  }

  reconcileSessionBindings = (
    resolveSession: (sessionId: string) => ChatSession | undefined
  ): void => {
    for (const pendingSessionId of this.queues.keys()) {
      const pendingSession = resolveSession(pendingSessionId)
      if (pendingSession?.isPending && pendingSession.pendingBindingSessionId) {
        this.pendingBindingSessionIds.set(
          pendingSessionId,
          pendingSession.pendingBindingSessionId
        )
      }
    }
    for (const [pendingSessionId, sessionId] of [...this.pendingBindingSessionIds]) {
      const pendingSession = resolveSession(pendingSessionId)
      if (pendingSession?.isPending) {
        if (pendingSession.pendingBindingSessionId) {
          this.pendingBindingSessionIds.set(
            pendingSessionId,
            pendingSession.pendingBindingSessionId
          )
        }
        continue
      }
      if (pendingSession) continue
      const boundSession = resolveSession(sessionId)
      if (boundSession) {
        this.rebindSession(pendingSessionId, boundSession)
      } else {
        // The pending Session was cancelled before its durable identity was published.
        this.pendingBindingSessionIds.delete(pendingSessionId)
      }
    }
  }

  rebindSession = (pendingSessionId: string, boundSession: ChatSession): void => {
    const sessionId = boundSession.id
    if (!pendingSessionId || !sessionId || pendingSessionId === sessionId) return
    this.pendingBindingSessionIds.delete(pendingSessionId)
    const pendingItems = this.queues.get(pendingSessionId)
    if (!pendingItems) return
    const graph = boundSession.conversationGraph
    const activeFrame = graph?.frames.find((candidate) => candidate.id === graph.activeFrameId)
    const boundItems = this.queues.get(sessionId) ?? []
    this.queues.delete(pendingSessionId)
    this.queues.set(sessionId, [
      ...boundItems,
      ...pendingItems.map((item) => ({
        ...item,
        sessionId,
        agentFrameId: activeFrame?.id ?? item.agentFrameId,
        messageBranchId: activeFrame?.activeBranchId ?? item.messageBranchId,
        error: undefined,
        deferredUntilReady: false,
        deferredUntilIdle: true
      }))
    ])
    const dispatch = this.dispatches.get(pendingSessionId)
    if (dispatch) {
      this.dispatches.delete(pendingSessionId)
      this.dispatches.set(sessionId, dispatch)
    }
    this.emit()
  }

  replaceItem = (
    sessionId: string,
    itemId: string,
    update: Partial<
      Pick<
        MessageQueueItem,
        'phase' | 'error' | 'deferredUntilIdle' | 'deferredUntilReady' | 'messageAppended'
      >
    >
  ): void => {
    const items = this.itemsFor(sessionId)
    const index = items.findIndex((item) => item.id === itemId)
    if (index < 0) return
    const next = [...items]
    next[index] = { ...next[index], ...update }
    this.queues.set(sessionId, next)
    this.emit()
  }

  discardSession = (
    sessionId: string,
    discardSnapshot: WorkspaceMessageQueueControllerOptions['composer']['discardSnapshot']
  ): void => {
    this.pendingBindingSessionIds.delete(sessionId)
    for (const item of this.itemsFor(sessionId)) {
      if (item.snapshot) discardSnapshot(item.snapshot)
      item.application?.resolve(undefined)
    }
    this.queues.delete(sessionId)
    this.emit()
  }

  emit = (announcement?: string): void => {
    this.snapshot = {
      queues: new Map(this.queues),
      announcement: announcement ?? this.snapshot.announcement
    }
    for (const listener of this.listeners) listener()
  }

  connect(
    source: WorkspaceMessageQueueControllerOptions['subscribeSessionChanges'],
    drain: () => void,
    discardSnapshot: WorkspaceMessageQueueControllerOptions['composer']['discardSnapshot']
  ): void {
    this.discardSnapshot = discardSnapshot
    const liveSource = this.runtimeOptions?.subscribeSessionChanges ?? source
    if (
      this.sessionSubscription?.source === liveSource &&
      this.sessionSubscription.drain === drain
    ) {
      return
    }
    this.sessionSubscription?.unsubscribe()
    this.sessionSubscription = { source: liveSource, drain, unsubscribe: liveSource(drain) }
  }

  updateRuntime(options: WorkspaceMessageQueueRuntimeOptions): void {
    this.runtimeOptions = options
    const current = this.sessionSubscription
    if (current && current.source !== options.subscribeSessionChanges) {
      current.unsubscribe()
      this.sessionSubscription = {
        source: options.subscribeSessionChanges,
        drain: current.drain,
        unsubscribe: options.subscribeSessionChanges(current.drain)
      }
    }
    ;(this.sessionSubscription?.drain ?? this.fallbackDrain)?.()
  }

  resolveOptions(
    fallback: WorkspaceMessageQueueControllerOptions
  ): WorkspaceMessageQueueControllerOptions {
    return this.runtimeOptions ? { ...fallback, ...this.runtimeOptions } : fallback
  }

  dispose(): void {
    this.sessionSubscription?.unsubscribe()
    this.sessionSubscription = undefined
    this.runtimeOptions = undefined
    this.fallbackDrain = undefined
    for (const items of this.queues.values()) {
      for (const item of items) {
        if (item.snapshot && item.phase !== 'sending') this.discardSnapshot?.(item.snapshot)
        item.application?.resolve(undefined)
      }
    }
    this.queues.clear()
    this.dispatches.clear()
    this.pendingBindingSessionIds.clear()
    this.emit()
  }
}

export { WorkspaceMessageQueueOwner }
export type {
  ApplicationMessageQueueAdmission,
  MessageQueueAdmission,
  MessageQueueDispatch,
  MessageQueueError,
  MessageQueueItem,
  MessageQueuePhase,
  MessageQueueSnapshot,
  WorkspaceMessageQueueControllerOptions,
  WorkspaceMessageQueueRuntimeOptions
}

export type { MessageQueueEditIntent }
