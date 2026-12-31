import type { UpdateApplyOptions, UpdateDownloadOptions, UpdateStatus } from '../../shared/update'
import type { UpdateStrategy } from './strategy'

// Store packages own a read-only installation under WindowsApps. Microsoft Store distributes
// package updates, so the desktop app must not discover or launch the NSIS installer feed.
export class StoreUpdateStrategy implements UpdateStrategy {
  private readonly status: UpdateStatus

  constructor(currentVersion: string) {
    this.status = {
      state: 'up-to-date',
      current: currentVersion,
      managedByStore: true
    }
  }

  getStatus(): UpdateStatus {
    return this.status
  }

  async check(): Promise<UpdateStatus> {
    return this.status
  }

  async recheck(): Promise<UpdateStatus> {
    return this.status
  }

  async download(_options?: UpdateDownloadOptions): Promise<UpdateStatus> {
    return this.status
  }

  async cancel(): Promise<UpdateStatus> {
    return this.status
  }

  async apply(_options?: UpdateApplyOptions): Promise<UpdateStatus> {
    return this.status
  }
}
