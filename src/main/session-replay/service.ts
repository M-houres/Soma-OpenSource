import { SessionReadingOwner } from './session-reading'
import {
  unlinkSessionReadingRequestSchema,
  type UnlinkSessionReadingRequest
} from '../../shared/session-replay'
import type { PersistedChatSession } from '../../shared/session-persistence'
import {
  sessionReplayRequestSchema,
  sessionReplayListRequestSchema,
  saveSessionReplayProgressRequestSchema,
  saveSessionDiscussionSnapshotRequestSchema,
  getSessionDiscussionSnapshotRequestSchema,
  type SaveSessionDiscussionSnapshotRequest,
  type GetSessionDiscussionSnapshotRequest,
  type SessionDiscussionSnapshot,
  type SessionReplayRequest,
  type SessionReplayListRequest,
  type SessionReplaySnapshot,
  type SaveSessionReplayProgressRequest,
  type SaveSessionReplayProgressResult
} from '../../shared/session-replay'
import { SessionReplayRepository, replayViewSnapshot } from './repository'

type SessionRead =
  { status: 'found'; session: PersistedChatSession } | { status: 'missing' | 'unreadable' }
export type SessionReplaySessions = {
  read(projectId: string, sessionId: string): Promise<SessionRead>
}
type DataRootAdmission = <T>(operation: () => Promise<T>) => Promise<T>
type SessionReplayProjectAccess = Readonly<{
  assertProjectAccess(projectId: string): Promise<void>
}>

export class SessionReplayService {
  constructor(
    private readonly repository: SessionReplayRepository,
    private readonly sessions: SessionReplaySessions,
    private readonly withDataRootWrite: DataRootAdmission = (operation) => operation(),
    private readonly reading?: SessionReadingOwner,
    private readonly projectAccess?: SessionReplayProjectAccess
  ) {}

  private async assertProjectAccess(projectId: string): Promise<void> {
    if (this.projectAccess) await this.projectAccess.assertProjectAccess(projectId)
  }

  async unlinkSession(input: UnlinkSessionReadingRequest): Promise<void> {
    const request = unlinkSessionReadingRequestSchema.parse(input)
    await this.assertProjectAccess(request.projectId)
    if (!this.reading) throw new Error('Session reading is unavailable.')
    await this.withDataRootWrite(() => this.reading!.unlink(request))
  }

  async get(input: SessionReplayRequest): Promise<SessionReplaySnapshot> {
    const request = sessionReplayRequestSchema.parse(input)
    await this.assertProjectAccess(request.projectId)
    const client = await this.repository.getClient()
    const [project, row, source] = await Promise.all([
      client.project.findFirst({ where: { id: request.projectId, deletedAt: null } }),
      this.repository.get(request),
      this.sessions.read(request.projectId, request.sourceSessionId)
    ])
    const sourceStatus = !project
      ? 'missing'
      : source.status !== 'found'
        ? source.status
        : project.archivedAt || source.session.archivedAt !== undefined
          ? 'archived'
          : 'available'
    return {
      ...request,
      sourceStatus,
      ...(source.status === 'found' ? { sourceTitle: source.session.title } : {}),
      ...(replayViewSnapshot(row) ? { view: replayViewSnapshot(row) } : {})
    }
  }

  async list(input: SessionReplayListRequest): Promise<SessionReplaySnapshot[]> {
    const { projectId } = sessionReplayListRequestSchema.parse(input)
    await this.assertProjectAccess(projectId)
    const rows = await this.repository.list(projectId)
    return Promise.all(
      rows.map(({ sessionId }) => this.get({ projectId, sourceSessionId: sessionId }))
    )
  }

  async saveView(
    input: SaveSessionReplayProgressRequest
  ): Promise<SaveSessionReplayProgressResult> {
    const request = saveSessionReplayProgressRequestSchema.parse(input)
    await this.assertProjectAccess(request.projectId)
    return this.withDataRootWrite(async () => {
      const source = await this.sessions.read(request.projectId, request.sourceSessionId)
      if (source.status !== 'found') throw new Error('The source Session cannot be read.')
      return this.repository.saveView(request)
    })
  }

  async saveSelectionSnapshot(input: SaveSessionDiscussionSnapshotRequest): Promise<void> {
    const request = saveSessionDiscussionSnapshotRequestSchema.parse(input)
    await this.assertProjectAccess(request.projectId)
    return this.withDataRootWrite(async () => {
      const saved = await this.repository.getSelectionSnapshot({
        projectId: request.projectId,
        id: request.context.id
      })
      // Exact retries remain possible after source removal. A new reference always needs a readable source.
      if (!saved) {
        const source = await this.sessions.read(request.projectId, request.sourceSessionId)
        if (source.status !== 'found') throw new Error('The source Session cannot be read.')
      }
      await this.repository.saveSelectionSnapshot(request.context)
    })
  }

  getSelectionSnapshot(
    input: GetSessionDiscussionSnapshotRequest
  ): Promise<SessionDiscussionSnapshot | undefined> {
    return this.readSelectionSnapshot(input)
  }

  private async readSelectionSnapshot(
    input: GetSessionDiscussionSnapshotRequest
  ): Promise<SessionDiscussionSnapshot | undefined> {
    const request = getSessionDiscussionSnapshotRequestSchema.parse(input)
    await this.assertProjectAccess(request.projectId)
    return this.repository.getSelectionSnapshot(request)
  }

  async listSelectionSnapshots(input: SessionReplayRequest): Promise<SessionDiscussionSnapshot[]> {
    const request = sessionReplayRequestSchema.parse(input)
    await this.assertProjectAccess(request.projectId)
    return this.repository.listSelectionSnapshots(request)
  }
}
