import { isDeepStrictEqual } from 'node:util'
import { randomUUID } from 'node:crypto'
import { reviewPrivateDestination } from '@aipoch/notebook-network-sandbox'
import {
  type PrivateDestinationRequest,
  type PrivateDestinationReview,
  type NetworkDestinationGrantRequest,
  type NotebookNetworkSettings
} from '../../shared/notebook-network-settings'
import {
  normalizeDestinationGrants,
  normalizeNetworkHostname,
  normalizeNotebookNetworkSettings,
  normalizeTrustedPrivateDestinations
} from '../../shared/notebook-network'
import { providerNetworkDestination } from '../../shared/provider-network-authorization'
import type { SetNotebookNetworkRequest } from '../../shared/settings'
import type { SettingsRepository } from './repository'
import type { ApplySharedDestination } from './types'

type NotebookNetworkSettingsOwnerOptions = Readonly<{
  repository: Pick<SettingsRepository, 'getSettings' | 'setNotebookNetwork'>
  apply: (settings: NotebookNetworkSettings) => Promise<void>
}>

class NotebookNetworkSettingsOwner {
  private writeTail: Promise<void> = Promise.resolve()

  constructor(private readonly options: NotebookNetworkSettingsOwnerOptions) {}

  async get(): Promise<NotebookNetworkSettings> {
    return normalizeNotebookNetworkSettings(
      (await this.options.repository.getSettings()).notebookNetwork
    )
  }

  review(request: PrivateDestinationRequest): Promise<PrivateDestinationReview> {
    return reviewPrivateDestination(request)
  }

  set(request: SetNotebookNetworkRequest): Promise<NotebookNetworkSettings> {
    return this.enqueue((current) => this.mergeRequest(current, request))
  }

  allowDomain(hostname: string): Promise<NotebookNetworkSettings> {
    return this.enqueue((current) => ({
      ...current,
      allowedDomains: [...new Set([...current.allowedDomains, hostname])]
    }))
  }

  allowDestination(request: NetworkDestinationGrantRequest): Promise<NotebookNetworkSettings> {
    const hostname = normalizeNetworkHostname(request.hostname)
    if (
      !hostname ||
      (!hostname.includes('.') && !hostname.includes(':')) ||
      !Number.isInteger(request.port) ||
      request.port < 1 ||
      request.port > 65_535 ||
      (request.protocol !== 'http' && request.protocol !== 'https') ||
      !request.projectId ||
      !request.sessionId
    ) {
      return Promise.reject(new Error('Invalid Notebook destination authorization.'))
    }
    const approvedAddresses = [...new Set(request.approvedAddresses ?? [])]
      .map(normalizeNetworkHostname)
      .filter((address): address is string => address !== undefined)
      .sort()
    return this.enqueue((current) => {
      const id = randomUUID()
      const grant = {
        id,
        hostname,
        port: request.port,
        protocol: request.protocol,
        approvedAddresses,
        scope: request.scope ?? 'global',
        projectId: request.projectId,
        sessionId: request.sessionId,
        recordId: `approval-${id}`,
        createdAt: Date.now()
      }
      const existing = normalizeDestinationGrants(current.destinationGrants ?? [])
      const destinationGrants = [
        ...existing.filter(
          (entry) =>
            entry.revokedAt !== undefined ||
            entry.hostname !== hostname ||
            entry.port !== request.port ||
            (entry.protocol ?? 'https') !== request.protocol
        ),
        grant
      ]
      return { ...current, destinationGrants: normalizeDestinationGrants(destinationGrants) }
    })
  }

  // Provider and Notebook rule commit together in the settings repository. The live sandbox
  // refresh is serialized with every other Notebook network setting and rolled back on failure.
  commitSharedDestination(write: (apply: ApplySharedDestination) => Promise<void>): Promise<void> {
    const operation = this.writeTail.then(() =>
      write(async (undoWrite) => {
        const refresh = async (): Promise<void> => {
          await this.options.apply(await this.get())
        }
        try {
          await refresh()
        } catch (error) {
          const errors: unknown[] = [error]
          for (const recover of [undoWrite, refresh]) {
            try {
              await recover()
            } catch (rollbackError) {
              errors.push(rollbackError)
            }
          }
          if (errors.length > 1) {
            throw new AggregateError(errors, 'Could not apply or restore Notebook network access.')
          }
          throw error
        }
      })
    )
    this.writeTail = operation.then(
      () => undefined,
      () => undefined
    )
    return operation
  }

  private enqueue(
    update: (
      current: NotebookNetworkSettings
    ) => NotebookNetworkSettings | Promise<NotebookNetworkSettings>
  ): Promise<NotebookNetworkSettings> {
    const operation = this.writeTail.then(() => this.commit(update))
    this.writeTail = operation.then(
      () => undefined,
      () => undefined
    )
    return operation
  }

  private async mergeRequest(
    current: NotebookNetworkSettings,
    request: SetNotebookNetworkRequest
  ): Promise<NotebookNetworkSettings> {
    let requested = normalizeNotebookNetworkSettings(request)
    if (request.trustedPrivateDestinations === undefined) {
      // Public-only and historical clients must not erase independently reviewed grants.
      requested = { ...requested, trustedPrivateDestinations: current.trustedPrivateDestinations }
    } else {
      const rules = normalizeTrustedPrivateDestinations(request.trustedPrivateDestinations)
      if (!isDeepStrictEqual(rules, request.trustedPrivateDestinations))
        throw new Error('Invalid trusted private service.')
      if (
        !isDeepStrictEqual(
          request.baseTrustedPrivateDestinations ?? [],
          current.trustedPrivateDestinations ?? []
        )
      )
        throw new Error('Private services changed. Reopen this page before saving.')
      const savedProviders = (await this.options.repository.getSettings()).providers
      for (const rule of rules) {
        if (
          (current.trustedPrivateDestinations ?? []).some((saved) => isDeepStrictEqual(saved, rule))
        )
          continue
        if (rule.sharedWithAgent === true) {
          const matchedProvider = savedProviders.some((provider) => {
            if (provider.type !== 'custom') return false
            const destination = providerNetworkDestination(provider.baseUrl ?? '')
            return destination
              ? destination.hostname === rule.hostname &&
                  destination.port === rule.port &&
                  destination.protocol === rule.protocol
              : false
          })
          if (!matchedProvider) {
            throw new Error('Shared HTTP destinations must match a saved model provider.')
          }
          continue
        }
        const review = await this.review(rule)
        if (!review.ok || !isDeepStrictEqual(review.destination, rule))
          throw new Error('Private service addresses changed. Review the service again.')
      }
    }
    if (request.destinationGrants === undefined) {
      requested = { ...requested, destinationGrants: current.destinationGrants }
    } else {
      const grants = normalizeDestinationGrants(request.destinationGrants)
      if (!isDeepStrictEqual(grants, request.destinationGrants)) {
        throw new Error('Invalid Notebook destination authorization.')
      }
      if (
        request.baseDestinationGrants !== undefined &&
        !isDeepStrictEqual(
          normalizeDestinationGrants(request.baseDestinationGrants),
          current.destinationGrants ?? []
        )
      ) {
        throw new Error('Notebook destination grants changed. Reopen this page before saving.')
      }
    }
    if (request.baseAllowedDomains === undefined) return requested

    const baseline = normalizeNotebookNetworkSettings({
      ...requested,
      allowedDomains: request.baseAllowedDomains
    }).allowedDomains
    const requestedDomains = new Set(requested.allowedDomains)
    const baselineDomains = new Set(baseline)
    const removed = new Set(baseline.filter((domain) => !requestedDomains.has(domain)))
    const added = requested.allowedDomains.filter((domain) => !baselineDomains.has(domain))
    return {
      ...requested,
      allowedDomains: [
        ...new Set([...current.allowedDomains.filter((domain) => !removed.has(domain)), ...added])
      ]
    }
  }

  private async commit(
    update: (
      current: NotebookNetworkSettings
    ) => NotebookNetworkSettings | Promise<NotebookNetworkSettings>
  ): Promise<NotebookNetworkSettings> {
    const previous = await this.get()
    const stored = await this.options.repository.setNotebookNetwork(await update(previous))
    const notebookNetwork = normalizeNotebookNetworkSettings(stored.notebookNetwork)
    try {
      await this.options.apply(notebookNetwork)
    } catch (error) {
      const rollbackErrors: unknown[] = []
      try {
        await this.options.repository.setNotebookNetwork(previous)
      } catch (rollbackError) {
        rollbackErrors.push(rollbackError)
      }
      try {
        await this.options.apply(previous)
      } catch (rollbackError) {
        rollbackErrors.push(rollbackError)
      }
      if (rollbackErrors.length > 0) {
        throw new AggregateError(
          [error, ...rollbackErrors],
          'Could not apply or restore Notebook network access.'
        )
      }
      throw error
    }
    return notebookNetwork
  }
}

export { NotebookNetworkSettingsOwner }
