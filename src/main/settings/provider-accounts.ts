import { isDeepStrictEqual } from 'node:util'
import { BootstrapError } from '../../shared/bootstrap'
import type { ChatApiEndpoint } from '../../shared/model-preference-contract'
import {
  customProviderRequiresKey,
  getCustomProviderBaseUrlError
} from '../../shared/provider-base-url'
import {
  providerNetworkDestination,
  providerNetworkDestinationIsTrusted
} from '../../shared/provider-network-authorization'
import { defaultVendorModel, isOfficialVendorId } from '../../shared/provider-registry'
import type { ReasoningEffortProfile } from '../../shared/reasoning-effort'
import type {
  ProviderDeletionScenarioModelHandling,
  ProviderDraft,
  ProviderValidationTarget,
  ProviderView,
  RefreshProviderModelsRequest,
  RefreshProviderModelsResult,
  SaveValidatedProviderResult,
  UpsertProviderRequest,
  ValidateProviderRequest,
  ValidateProviderResult,
  XaiOAuthDeviceAuthorization
} from '../../shared/settings'
import type { SomaCommerceManagedModel } from '../../shared/soma-commerce'
import {
  CLAUDE_ISOLATED_PROVIDER_ID,
  CLAUDE_SHARED_PROVIDER_ID,
  ENDPOINT_PATHS,
  XAI_SUBSCRIPTION_PROVIDER_ID,
  claudeIsolatedProviderIdentity,
  claudeSharedProviderIdentity,
  codexSubscriptionProviderIdentity,
  isClaudeSubscriptionProvider,
  isCodexSubscriptionProvider,
  isProviderUsableByFramework,
  isSomaManagedProvider,
  isSomaManagedProviderId,
  isXaiSubscriptionProvider,
  preferredEndpoint,
  providerEndpoints,
  resolveAgentFrameworkForSettings,
  requiresChatCompletionsBridge,
  somaManagedProviderIdentity,
  xaiSubscriptionProviderIdentity
} from '../../shared/settings'
import { getAgentFramework, type AgentFrameworkId } from '../agent-framework'
import { netFetchStandard } from '../network-fetch'
import { type ClaudeIsolatedAuthControllerPort } from './claude-isolated-auth'
import { type ClaudeSharedAuthControllerPort } from './claude-shared-auth'
import { ensureCodexAuthHome, type CodexAuthControllerPort } from './codex-auth'
import { encryptKey, maskKey, tryDecryptKey } from './crypto'
import {
  CLAUDE_SHARED_DISCONNECTED_MESSAGE,
  ProviderAuthLifecycleOwner
} from './provider-auth-lifecycle'
import { resolveProviderDraft } from './provider-draft-projection'
import type { ResolvedProvider } from './provider-env'
import { ProviderModelCatalogOwner } from './provider-model-catalog-owner'
import {
  assertProviderCapacity,
  assertProviderDraftLimits,
  assertProviderModelLimit
} from './provider-resource-limits'
import {
  ProviderRuntimeProjectionOwner,
  requiresNativeResponsesCompatibility,
  type ProviderRuntimeTarget,
  type RuntimeProviderModelSelection
} from './provider-runtime-projection'
import { resolveCustomTokenLimits } from './provider-token-limits'
import {
  buildProviderValidationPatch,
  targetForValidationResult
} from './provider-validation-state'
import type { SettingsRepository } from './repository'
import type { SystemProxyEnvironment } from './system-proxy'
import type { ApplySharedDestination, StoredProvider, StoredSettings } from './types'
import { validateProvider as validateProviderTarget } from './validate'
import type { XaiOAuthControllerPort } from './xai-oauth'
import { XaiProviderAccountOwner } from './xai-provider-account-owner'

// A stored API key is only reusable while it still targets the same provider type and endpoint.
// Official endpoints are identified by vendor + region; custom endpoints by their URL origin. This
// prevents an edit that changes only the base URL (or official vendor) from silently sending the
// previous credential to a different service.
const providerKeyReuseScope = (
  provider: Pick<StoredProvider, 'type' | 'baseUrl' | 'vendorId' | 'region'>
): string | undefined => {
  if (provider.type === 'custom') {
    if (!provider.baseUrl) return undefined
    try {
      return `custom:${new URL(provider.baseUrl).origin}`
    } catch {
      return undefined
    }
  }
  if (provider.type === 'official') {
    // Official endpoints come from the signed provider registry, so one vendor's key may follow a
    // region change. Switching to another vendor or to a custom URL still requires a new key.
    return provider.vendorId ? `official:${provider.vendorId}` : undefined
  }
  return undefined
}

const canReuseProviderKey = (
  existing: StoredProvider | undefined,
  next: StoredProvider
): boolean => {
  const scope = providerKeyReuseScope(next)
  return (
    Boolean(existing?.keyRef) &&
    scope !== undefined &&
    scope === (existing ? providerKeyReuseScope(existing) : undefined)
  )
}

type ProviderAccountsModuleOptions = {
  repository: SettingsRepository
  commitSharedDestination?: (
    write: (apply: ApplySharedDestination) => Promise<void>
  ) => Promise<void>
  storageRoot: string
  userClaudeDir: string
  userCodexDir: string
  allocateSettingsIdSequence: () => number
  resolveCodexExecutable: (
    adapterPath: string | undefined,
    nativePath: string | undefined
  ) => Promise<string>
  resolveCodexProxyEnvironment: () => Promise<SystemProxyEnvironment | undefined>
  runClaudeSubscriptionProbe: (
    provider: ResolvedProvider,
    settings: StoredSettings
  ) => Promise<ValidateProviderResult>
  getSomaManagedAccessToken?: () => Promise<string | undefined>
  listSomaManagedModels?: () => Promise<SomaCommerceManagedModel[]>
  codexAuth?: CodexAuthControllerPort
  claudeIsolatedAuth?: ClaudeIsolatedAuthControllerPort
  claudeSharedAuth?: ClaudeSharedAuthControllerPort
  xaiOAuth?: XaiOAuthControllerPort
}
// Owns durable provider records and every provider-specific validation/authentication lifecycle;
// executable installation, runtime spawn, live ACP reconnect, and transports remain outside.
class ProviderAccountsModule {
  private readonly repository: SettingsRepository
  private readonly runtimeProjection = new ProviderRuntimeProjectionOwner()
  private readonly auth: ProviderAuthLifecycleOwner
  private readonly xai: XaiProviderAccountOwner
  private readonly modelCatalog: ProviderModelCatalogOwner
  private readonly providerValidationGenerations = new Map<string, number>()

  constructor(private readonly options: ProviderAccountsModuleOptions) {
    this.repository = options.repository
    this.auth = new ProviderAuthLifecycleOwner({
      ...options,
      resolveProvider: (provider, model) => this.runtimeProjection.resolveProvider(provider, model)
    })
    this.xai = new XaiProviderAccountOwner(
      this.repository,
      (operation) => this.auth.serializeAccountMutation(operation),
      options.xaiOAuth
    )
    this.modelCatalog = new ProviderModelCatalogOwner(
      this.repository,
      (provider) => this.resolveProvider(provider),
      () => this.xai.getAccessCredential(),
      options.listSomaManagedModels
    )
  }

  async dispose(): Promise<void> {
    await Promise.all([this.auth.dispose(), Promise.resolve().then(() => this.xai.cancelLogin())])
  }

  async prepareBootstrapCodex(): Promise<void> {
    await this.auth.serializeAccountMutation(async () => {
      const settings = await this.repository.getSettings()
      const identity = codexSubscriptionProviderIdentity()
      const existing = settings.providers.find(({ id }) => id === identity.id)
      if (
        (settings.providers.length > 0 && !existing) ||
        (existing &&
          (existing.type !== 'codex-isolated' || existing.codexAuthMode !== 'isolated')) ||
        (settings.activeProviderId && settings.activeProviderId !== identity.id)
      )
        throw new BootstrapError('configuration_conflict')
      // The historical CLI may have already signed in to this app-owned home. Creating the
      // provider through ordinary upsert would clear that authentication; never import or clear it.
      await ensureCodexAuthHome('isolated', this.options.storageRoot, existing?.codexTransport)
      if (!existing)
        await this.repository.publishBootstrapProvider(
          settings,
          {
            ...identity,
            type: 'codex-isolated',
            codexAuthMode: 'isolated',
            apiEndpoints: ['responses']
          },
          false
        )
    })
  }

  async completeBootstrapCodex(): Promise<string> {
    return this.auth.serializeAccountMutation(async () => {
      const settings = await this.repository.getSettings()
      const identity = codexSubscriptionProviderIdentity()
      const provider = settings.providers.find(({ id }) => id === identity.id)
      if (provider?.type !== 'codex-isolated' || provider.codexAuthMode !== 'isolated')
        throw new BootstrapError('configuration_conflict')
      const result = await this.auth.validateProviderAuth(
        this.resolveProvider(provider),
        settings,
        provider
      )
      if (!result?.ok || !(await this.auth.isProviderKeyUsable(provider)))
        throw new BootstrapError('credential_invalid')
      await this.repository.publishBootstrapProvider(
        settings,
        {
          ...provider,
          ...buildProviderValidationPatch(provider, result, undefined)
        },
        true
      )
      return provider.id
    })
  }

  async bootstrapOpenAi(key: string, model: string): Promise<string> {
    const settings = await this.repository.getSettings()
    const id = 'cli-openai'
    const existing = settings.providers.find((provider) => provider.id === id)
    if (
      settings.agentFrameworkId !== 'codex' ||
      settings.providers.some((provider) => provider.id !== id) ||
      (settings.activeProviderId && settings.activeProviderId !== id) ||
      (existing &&
        (existing.type !== 'official' ||
          existing.vendorId !== 'openai' ||
          (settings.activeModel ?? existing.model) !== model ||
          !existing.keyRef ||
          tryDecryptKey(existing.keyRef) !== key))
    )
      throw new BootstrapError('configuration_conflict')
    if (
      this.resolveActiveModel(
        existing ?? { id, type: 'official', vendorId: 'openai', name: 'OpenAI', model },
        model
      ) !== model
    )
      throw new BootstrapError('invalid_request')
    const draft = { type: 'official' as const, vendorId: 'openai' as const, model, key }
    const result = await this.validateProvider({ draft })
    if (!result.ok) throw new BootstrapError('credential_invalid')
    const provider: StoredProvider = {
      ...existing,
      id,
      type: 'official',
      vendorId: 'openai',
      name: existing?.name ?? 'OpenAI',
      model: existing?.model ?? model,
      keyRef: existing?.keyRef ?? encryptKey(key),
      keyMask: maskKey(key)
    }
    await this.repository.publishBootstrapProvider(
      settings,
      {
        ...provider,
        ...buildProviderValidationPatch(provider, result, { model, endpoint: 'responses' })
      },
      true
    )
    return id
  }

  // Keeps provider-before-Connector ordering in SettingsService's whole-settings migration path.
  async migrateLegacyKeyRefs(providers: readonly StoredProvider[]): Promise<boolean> {
    let changed = false
    for (const provider of providers) {
      if (!provider.keyRef?.startsWith('plain:')) continue
      const key = tryDecryptKey(provider.keyRef)
      if (!key) continue
      await this.repository.upsertProvider({ ...provider, keyRef: encryptKey(key) })
      changed = true
    }
    return changed
  }
  async upsertProvider(request: UpsertProviderRequest): Promise<void> {
    return this.auth.serializeAccountMutation(() => this.upsertProviderNow(request))
  }
  private async prepareProvider(
    request: UpsertProviderRequest
  ): Promise<{ provider: StoredProvider; settings: StoredSettings }> {
    assertProviderDraftLimits(request)
    const settings = await this.repository.getSettings()
    if (
      request.requireExisting &&
      (!request.id || !settings.providers.some((provider) => provider.id === request.id))
    ) {
      throw new Error('Provider no longer exists.')
    }
    if (request.expectedConfigRevision !== undefined) {
      const source = settings.providers.find(({ id }) => id === request.id)
      if (
        !Number.isSafeInteger(request.expectedConfigRevision) ||
        request.expectedConfigRevision < 0 ||
        !source ||
        (source.configRevision ?? 0) !== request.expectedConfigRevision
      )
        throw new Error('Provider configuration changed. Your draft has not been saved.')
    }
    const subscriptionIdentity = isCodexSubscriptionProvider(request.type)
      ? codexSubscriptionProviderIdentity()
      : request.type === 'claude-isolated'
        ? claudeIsolatedProviderIdentity()
        : request.type === 'claude-shared'
          ? claudeSharedProviderIdentity()
          : request.type === 'xai-subscription'
            ? xaiSubscriptionProviderIdentity()
            : request.type === 'soma-managed'
              ? somaManagedProviderIdentity()
              : undefined
    const requestedId = subscriptionIdentity?.id ?? request.id
    const existing = requestedId
      ? settings.providers.find((provider) => provider.id === requestedId)
      : undefined
    assertProviderCapacity(settings.providers.length, existing !== undefined)
    const reimportCodexAuthentication =
      request.type === 'codex-shared' && request.reimportCodexAuthentication === true
    await this.auth.prepareCodexProviderUpsert(request, existing, () => {
      if (reimportCodexAuthentication && requestedId) {
        this.advanceProviderValidationGeneration(requestedId)
      }
    })

    const provider: StoredProvider = {
      id: subscriptionIdentity?.id ?? existing?.id ?? request.id ?? this.createProviderId(),
      type: request.type === 'codex-shared' ? 'codex-isolated' : request.type,
      name:
        subscriptionIdentity?.name ??
        (request.name?.trim() || existing?.name || 'Untitled provider')
    }

    const carryKey = (reuseExisting: boolean): boolean => {
      const previousKeyRef = reuseExisting ? existing?.keyRef : undefined
      const hasKey = Boolean(request.key) || Boolean(previousKeyRef)
      if (request.key) {
        provider.keyRef = encryptKey(request.key)
        provider.keyMask = maskKey(request.key)
      } else if (previousKeyRef) {
        provider.keyRef = previousKeyRef
        provider.keyMask = existing?.keyMask
      }
      return hasKey
    }

    let credentialsChanged = false
    if (isCodexSubscriptionProvider(request.type)) {
      provider.apiEndpoints = ['responses']
      provider.codexAuthMode = request.type === 'codex-shared' ? 'imported' : 'isolated'
      provider.codexTransport = request.codexTransport ?? existing?.codexTransport ?? 'auto'
      if (
        provider.codexTransport === 'auto' &&
        (existing?.codexTransport ?? 'auto') === 'auto' &&
        existing?.codexAutoUseHttps !== undefined
      ) {
        provider.codexAutoUseHttps = existing.codexAutoUseHttps
      }
      credentialsChanged =
        existing !== undefined &&
        (existing.codexAuthMode !== provider.codexAuthMode || reimportCodexAuthentication)
    } else if (request.type === 'xai-subscription') {
      provider.apiEndpoints = ['anthropic', 'openai', 'responses']
      provider.model = request.model?.trim() || existing?.model || defaultVendorModel('xai')
      if (existing?.fetchedModels) provider.fetchedModels = existing.fetchedModels
      if (existing?.keyRef) provider.keyRef = existing.keyRef
      if (existing?.accountEmail) provider.accountEmail = existing.accountEmail
      credentialsChanged = provider.model !== existing?.model
    } else if (request.type === 'claude-isolated') {
      provider.apiEndpoints = ['anthropic']
      if (existing?.keyRef) {
        provider.keyRef = existing.keyRef
        provider.keyMask = existing.keyMask
      }
      if (existing?.expiresAt !== undefined) provider.expiresAt = existing.expiresAt
      const model =
        request.model === undefined ? existing?.model : request.model.trim() || undefined
      credentialsChanged = model !== existing?.model
      if (model) provider.model = model
    } else if (request.type === 'claude-shared') {
      provider.apiEndpoints = ['anthropic']
      const model =
        request.model === undefined ? existing?.model : request.model.trim() || undefined
      credentialsChanged = model !== existing?.model
      if (model) provider.model = model
      if (existing?.disconnectedAt !== undefined) provider.disconnectedAt = existing.disconnectedAt
    } else if (request.type === 'soma-managed') {
      provider.apiEndpoints = ['openai']
      const modelKey = request.model?.trim() || existing?.model
      if (!modelKey) throw new Error('Choose a Soma managed model before saving.')
      if (!this.options.listSomaManagedModels) {
        throw new Error('The Soma managed model catalog is unavailable.')
      }
      const catalog = await this.options.listSomaManagedModels()
      const selectedModel = catalog.find((model) => model.modelKey === modelKey)
      if (!selectedModel) {
        throw new Error('This model is not available in the current Soma managed catalog.')
      }
      provider.model = selectedModel.modelKey
      provider.fetchedModels = catalog.map((model) => model.modelKey)
      provider.modelLabels = Object.fromEntries(
        catalog.map((model) => [model.modelKey, model.displayName])
      )
      if (selectedModel.contextWindow !== undefined)
        provider.contextWindow = selectedModel.contextWindow
      if (selectedModel.maxOutputTokens !== undefined)
        provider.maxOutputTokens = selectedModel.maxOutputTokens
      provider.supportsImageInput = selectedModel.supportsImageInput === true
      credentialsChanged = false
    } else if (request.type === 'official') {
      const vendorId = isOfficialVendorId(request.vendorId) ? request.vendorId : existing?.vendorId
      if (!vendorId) throw new Error('A vendor is required for an official provider.')
      const region = request.region ?? existing?.region
      provider.vendorId = vendorId
      if (region) provider.region = region
      if (existing?.fetchedModels && vendorId === existing.vendorId) {
        provider.fetchedModels = existing.fetchedModels
      }
      if (!carryKey(canReuseProviderKey(existing, provider))) {
        throw new Error('API key is required for an official provider.')
      }
      credentialsChanged =
        Boolean(request.key) ||
        provider.vendorId !== existing?.vendorId ||
        provider.region !== existing?.region
    } else if (request.type === 'custom') {
      const baseUrl = request.baseUrl?.trim() || existing?.baseUrl
      const model = request.model?.trim() || existing?.model
      const tokenLimits = resolveCustomTokenLimits(request, existing)
      if (!baseUrl) throw new Error('Base URL is required for a custom provider.')
      const baseUrlError = getCustomProviderBaseUrlError(baseUrl, {
        allowInsecureHttp: request.allowInsecureHttp === true
      })
      if (baseUrlError) throw new Error(baseUrlError)
      if (!model) throw new Error('Model is required for a custom provider.')
      provider.baseUrl = baseUrl
      provider.model = model
      // Local loopback gateways serve without a key; a remote gateway still requires one. A new
      // origin is treated like a new provider: the old credential is never forwarded automatically.
      if (
        !carryKey(canReuseProviderKey(existing, provider)) &&
        customProviderRequiresKey(baseUrl)
      ) {
        throw new Error('API key is required for a custom provider.')
      }
      Object.assign(provider, tokenLimits)
      provider.supportsImageInput =
        request.supportsImageInput ?? existing?.supportsImageInput ?? false
      provider.reasoningEffortPreset =
        request.reasoningEffortPreset ?? existing?.reasoningEffortPreset ?? 'standard-5'
      provider.reasoningEffortTransport =
        request.reasoningEffortTransport ?? existing?.reasoningEffortTransport ?? 'reasoning-effort'
      provider.apiEndpoints = request.apiEndpoints ?? existing?.apiEndpoints ?? ['anthropic']
      credentialsChanged =
        Boolean(request.key) ||
        provider.baseUrl !== existing?.baseUrl ||
        provider.model !== existing?.model ||
        provider.apiEndpoints.join(',') !== (existing?.apiEndpoints ?? []).join(',')
    }

    if (existing?.lastValidatedAt !== undefined && !credentialsChanged)
      provider.lastValidatedAt = existing.lastValidatedAt
    if (existing?.lastValidatedTarget !== undefined && !credentialsChanged)
      provider.lastValidatedTarget = existing.lastValidatedTarget
    const preserveValidationFailure =
      !credentialsChanged ||
      (provider.type === 'claude-shared' && provider.disconnectedAt !== undefined)
    if (existing?.lastValidationFailure !== undefined && preserveValidationFailure)
      provider.lastValidationFailure = existing.lastValidationFailure

    return { provider, settings }
  }

  private async upsertProviderNow(request: UpsertProviderRequest): Promise<void> {
    const { provider, settings } = await this.prepareProvider(request)
    const editId = request.requireExisting ? request.id : undefined
    if (isClaudeSubscriptionProvider(provider.type)) {
      const outgoingId =
        provider.type === 'claude-shared' ? CLAUDE_ISOLATED_PROVIDER_ID : CLAUDE_SHARED_PROVIDER_ID
      const collapsedCardWasActive =
        settings.activeProviderId === provider.id || settings.activeProviderId === outgoingId
      await this.repository.upsertProvider(provider, editId, {
        expectedConfigRevision: request.expectedConfigRevision
      })
      if (collapsedCardWasActive) {
        await this.repository.setActiveProvider(provider.id, this.resolveActiveModel(provider))
      }
      return
    }

    const networkDestination =
      request.allowInsecureHttp === true && provider.type === 'custom'
        ? providerNetworkDestination(provider.baseUrl ?? '')
        : undefined
    const persist = async (applySharedDestination?: ApplySharedDestination): Promise<void> => {
      await this.repository.upsertProvider(provider, editId, {
        expectedConfigRevision: request.expectedConfigRevision,
        ...(networkDestination
          ? {
              networkDestination,
              previouslyShared: providerNetworkDestinationIsTrusted(
                provider.baseUrl ?? '',
                settings.notebookNetwork?.trustedPrivateDestinations ?? []
              )
            }
          : {}),
        ...(provider.type === 'custom' ? { reconcileNetworkDestinations: true } : {}),
        ...(applySharedDestination ? { applySharedDestination } : {})
      })
    }
    if (provider.type === 'custom' && this.options.commitSharedDestination) {
      await this.options.commitSharedDestination(persist)
    } else {
      await persist()
    }
  }

  private async prepareProviderEdit(request: UpsertProviderRequest): Promise<{
    provider: StoredProvider
    settings: StoredSettings
    requireExisting: boolean
    expectedConfigRevision?: number
  }> {
    if (request.type !== 'custom' && request.type !== 'official')
      throw new Error('Connection testing edits requires an API-key provider.')
    const prepared = await this.prepareProvider(request)
    const existing = prepared.settings.providers.find(({ id }) => id === prepared.provider.id)
    return {
      ...prepared,
      requireExisting: Boolean(existing),
      expectedConfigRevision: existing ? (existing.configRevision ?? 0) : undefined
    }
  }

  async saveValidatedProvider(
    request: UpsertProviderRequest
  ): Promise<SaveValidatedProviderResult> {
    const prepared = await this.prepareProviderEdit(request)
    const saved = prepared.settings.providers.find(({ id }) => id === prepared.provider.id)
    // Validation metadata can change without a configuration revision. A successful probe of the
    // same connection must not overwrite a newer health observation while waiting to commit.
    const expectedValidationState =
      saved &&
      this.sameValidationTarget(
        this.resolveProvider(prepared.provider, undefined, request.allowInsecureHttp === true),
        this.resolveProvider(saved, undefined, request.allowInsecureHttp === true)
      )
        ? {
            lastValidatedAt: saved.lastValidatedAt,
            lastValidatedTarget: saved.lastValidatedTarget,
            lastValidationFailure: saved.lastValidationFailure
          }
        : undefined
    const validation = await this.validateProviderEdit(
      prepared.provider,
      prepared.settings,
      request.allowInsecureHttp === true
    )
    if (!validation.ok) return { validation }
    if (validation.applied === false)
      throw new Error(
        'Provider connection status changed. Your changes have not been saved. Test the connection again.'
      )
    const target = targetForValidationResult(validation, validation.testedTarget)
    const provider = {
      ...prepared.provider,
      ...buildProviderValidationPatch(
        expectedValidationState && saved ? saved : prepared.provider,
        validation,
        target
      )
    }
    await this.auth.serializeAccountMutation(async () => {
      const current = await this.repository.getSettings()
      const exists = current.providers.some(({ id }) => id === provider.id)
      if (!prepared.requireExisting && exists)
        throw new Error('Provider configuration changed. Your draft has not been saved.')
      assertProviderCapacity(current.providers.length, exists)
      const networkDestination =
        request.allowInsecureHttp === true && provider.type === 'custom'
          ? providerNetworkDestination(provider.baseUrl ?? '')
          : undefined
      const persist = async (applySharedDestination?: ApplySharedDestination): Promise<void> => {
        await this.repository.upsertProvider(
          provider,
          prepared.requireExisting ? provider.id : undefined,
          {
            expectedConfigRevision: prepared.expectedConfigRevision,
            expectedValidationState,
            ...(networkDestination
              ? {
                  networkDestination,
                  previouslyShared: providerNetworkDestinationIsTrusted(
                    provider.baseUrl ?? '',
                    prepared.settings.notebookNetwork?.trustedPrivateDestinations ?? []
                  )
                }
              : {}),
            ...(provider.type === 'custom' ? { reconcileNetworkDestinations: true } : {}),
            ...(applySharedDestination ? { applySharedDestination } : {})
          }
        )
      }
      if (provider.type === 'custom' && this.options.commitSharedDestination) {
        await this.options.commitSharedDestination(persist)
      } else {
        await persist()
      }
    })
    return { validation, providerId: provider.id }
  }

  async deleteProvider(
    id: string,
    scenarioModelHandling?: ProviderDeletionScenarioModelHandling
  ): Promise<void> {
    if (isSomaManagedProviderId(id))
      throw new Error('The built-in Soma managed provider cannot be deleted.')
    const settings = await this.repository.getSettings()
    if (settings.providers.some((provider) => provider.id === id && isXaiRecord(provider))) {
      await this.xai.logout()
    }

    const deletingCustom = settings.providers.some(
      (provider) => provider.id === id && provider.type === 'custom'
    )
    await this.auth.serializeAccountMutation(async () => {
      await this.auth.cleanupProviderBeforeDelete(id)
      const persist = async (applySharedDestination?: ApplySharedDestination): Promise<void> => {
        await this.repository.deleteProvider(id, scenarioModelHandling, {
          ...(deletingCustom ? { reconcileNetworkDestinations: true } : {}),
          ...(applySharedDestination ? { applySharedDestination } : {})
        })
      }
      if (deletingCustom && this.options.commitSharedDestination) {
        await this.options.commitSharedDestination(persist)
      } else {
        await persist()
      }
    })
  }

  beginXaiOAuthLogin(): Promise<XaiOAuthDeviceAuthorization> {
    return this.xai.beginLogin()
  }

  waitXaiOAuthLogin(): Promise<{ accountEmail?: string }> {
    return this.xai.waitForLogin()
  }

  cancelXaiOAuthLogin(): void {
    this.xai.cancelLogin()
  }

  async logoutXaiOAuth(): Promise<void> {
    this.advanceProviderValidationGeneration(XAI_SUBSCRIPTION_PROVIDER_ID)
    await this.xai.logout()
  }

  getXaiOAuthAccessToken(forceRefresh = false): Promise<string> {
    return this.xai.getAccessToken(forceRefresh)
  }

  cancelCodexLogin(): void {
    this.auth.cancelCodexLogin()
  }

  cancelClaudeLogin(): void {
    this.auth.cancelClaudeLogin()
  }

  async loginIsolatedCodex(): Promise<ValidateProviderResult> {
    return this.auth.loginIsolatedCodex()
  }

  async logoutIsolatedCodex(): Promise<ValidateProviderResult> {
    return this.auth.serializeAccountMutation(() => this.auth.logoutIsolatedCodex())
  }

  async loginIsolatedClaude(token: string): Promise<ValidateProviderResult> {
    return this.auth.loginIsolatedClaude(token)
  }

  async loginIsolatedClaudeBrowser(): Promise<ValidateProviderResult> {
    return this.auth.loginIsolatedClaudeBrowser()
  }

  async cancelClaudeIsolatedLogin(): Promise<void> {
    return this.auth.cancelClaudeIsolatedLogin()
  }

  async logoutIsolatedClaude(): Promise<ValidateProviderResult> {
    return this.auth.logoutIsolatedClaude()
  }

  async loginClaudeShared(): Promise<ValidateProviderResult> {
    return this.auth.loginClaudeShared()
  }

  async logoutClaudeShared(): Promise<ValidateProviderResult> {
    return this.auth.logoutClaudeShared()
  }

  async getClaudeSharedStatus(): Promise<ValidateProviderResult> {
    return this.auth.getClaudeSharedStatus()
  }

  async getClaudeIsolatedStatus(): Promise<ValidateProviderResult> {
    return this.auth.getClaudeIsolatedStatus()
  }
  async setActiveProvider(id: string, model?: string): Promise<void> {
    const settings = await this.repository.getSettings()
    const provider = settings.providers.find((candidate) => candidate.id === id)
    await this.repository.setActiveProvider(id, this.resolveActiveModel(provider, model))
  }
  async validateProvider(request: ValidateProviderRequest): Promise<ValidateProviderResult> {
    if ([request.providerId, request.draft, request.edit].filter(Boolean).length > 1)
      throw new Error('Choose exactly one provider validation target.')
    const allowInsecureHttp = request.allowInsecureHttp === true
    if (request.edit) {
      if (request.model !== undefined) throw new Error('Edit validation uses the form model.')
      const prepared = await this.prepareProviderEdit({
        ...request.edit,
        allowInsecureHttp
      })
      const result = await this.validateProviderEdit(
        prepared.provider,
        prepared.settings,
        allowInsecureHttp
      )
      const current = (await this.repository.getSettings()).providers.find(
        ({ id }) => id === prepared.provider.id
      )
      if (
        prepared.requireExisting &&
        (!current || (current.configRevision ?? 0) !== prepared.expectedConfigRevision)
      )
        return { ...result, applied: false }
      return result
    }
    if (request.draft) {
      assertProviderDraftLimits(request.draft)
      if (request.draft.type === 'custom' && request.draft.baseUrl?.trim()) {
        const baseUrlError = getCustomProviderBaseUrlError(request.draft.baseUrl.trim(), {
          allowInsecureHttp
        })
        if (baseUrlError) throw new Error(baseUrlError)
      }
    }
    assertProviderModelLimit(request.model)
    const settings = await this.repository.getSettings()
    const resolved = this.resolveValidationTarget(request, settings)
    if (!resolved) {
      return { ok: false, category: 'unknown', message: 'No provider to validate.' }
    }

    return this.validateResolvedProvider(request, settings, resolved)
  }

  private async validateProviderEdit(
    candidate: StoredProvider,
    settings: StoredSettings,
    allowInsecureHttp = false
  ): Promise<ValidateProviderResult & { testedTarget: ProviderValidationTarget }> {
    const provider = this.resolveProvider(candidate, undefined, allowInsecureHttp)
    const saved = settings.providers.find(({ id }) => id === candidate.id)
    // A failure belongs to the saved connection only when the tested input resolves to that exact
    // connection. Candidate credentials and routes must never change the original account's health.
    const storedId =
      saved &&
      this.sameValidationTarget(provider, this.resolveProvider(saved, undefined, allowInsecureHttp))
        ? saved.id
        : undefined
    const result = await this.validateResolvedProvider(
      { model: provider.model },
      settings,
      { provider, storedId },
      'definitive-failures'
    )
    return {
      ...result,
      testedTarget: {
        model: provider.model,
        endpoint: preferredEndpoint(
          provider.apiEndpoints ?? ['anthropic'],
          this.validationFrameworkEndpoints(provider, settings) ?? [
            'anthropic',
            'openai',
            'responses'
          ]
        )
      }
    }
  }

  private validationFrameworkEndpoints(
    provider: ResolvedProvider,
    settings: StoredSettings
  ): readonly ChatApiEndpoint[] | undefined {
    // The managed gateway is an OpenAI Chat provider. Claude Code reaches it through the
    // app-owned Messages -> Chat compatibility bridge, so validating the direct Anthropic route
    // would look for a base URL the keyless managed provider never has.
    if (isSomaManagedProvider(provider.type)) return ['openai']
    const framework = getAgentFramework(resolveAgentFrameworkForSettings(settings))
    const incompatibility = this.frameworkIncompatibilityMessage(provider, framework)
    return isXaiSubscriptionProvider(provider.type)
      ? ['responses']
      : !incompatibility &&
          framework.id === 'codebuddy' &&
          requiresChatCompletionsBridge(provider, framework)
        ? providerEndpoints(provider)
        : incompatibility || framework.id === 'codex'
          ? undefined
          : framework.supportedApiTypes
  }

  private async validateResolvedProvider(
    request: ValidateProviderRequest,
    settings: StoredSettings,
    resolved: { provider: ResolvedProvider; storedId?: string },
    healthPolicy: 'all' | 'definitive-failures' = 'all'
  ): Promise<ValidateProviderResult> {
    const storedValidationTarget = resolved.storedId
      ? settings.providers.find((provider) => provider.id === resolved.storedId)
      : undefined
    const validationGeneration = resolved.storedId
      ? this.advanceProviderValidationGeneration(resolved.storedId)
      : undefined
    const framework = getAgentFramework(resolveAgentFrameworkForSettings(settings))
    // Subscription providers (Codex, both Claude modes) are framework-bound by credential, not by
    // endpoint: under a foreign framework their auth-status check owns the verdict, and a pairing
    // flag on top of it would only invite a probe against a base URL they do not have.
    const incompatibility =
      isCodexSubscriptionProvider(resolved.provider.type) ||
      isClaudeSubscriptionProvider(resolved.provider.type)
        ? undefined
        : this.frameworkIncompatibilityMessage(resolved.provider, framework)

    let expectedKeyRef = storedValidationTarget?.keyRef
    let xaiAuthResult: ValidateProviderResult | undefined
    let somaManagedAuthResult: ValidateProviderResult | undefined
    let validationProvider = resolved.provider
    if (storedValidationTarget && isXaiSubscriptionProvider(storedValidationTarget.type)) {
      try {
        const credential = await this.xai.getAccessCredential()
        expectedKeyRef = credential.keyRef
        validationProvider = {
          ...resolved.provider,
          key: credential.token,
          apiEndpoints: ['responses']
        }
      } catch (error) {
        xaiAuthResult = {
          ok: false,
          category: 'auth',
          message: error instanceof Error ? error.message : 'xAI sign-in is unavailable.'
        }
      }
    }
    if (isSomaManagedProvider(resolved.provider.type)) {
      const accessToken = await this.options.getSomaManagedAccessToken?.().catch(() => undefined)
      if (accessToken?.trim()) {
        validationProvider = { ...validationProvider, key: accessToken.trim() }
      } else {
        somaManagedAuthResult = {
          ok: false,
          category: 'auth',
          message: 'Sign in to Soma before using managed models.'
        }
      }
    }
    const authResult =
      incompatibility || xaiAuthResult
        ? undefined
        : await this.auth.validateProviderAuth(resolved.provider, settings, storedValidationTarget)
    const usesCompatibilityTransport = requiresChatCompletionsBridge(resolved.provider, framework)
    // An incompatible pairing no longer replaces the probe: compatibility is a derivable
    // (provider, framework) relationship, not an endpoint-health fact. The probe still runs —
    // framework-agnostic, against the provider's own declared routes (same as Codex) — so a
    // passing test stays valid across framework switches; the mismatch rides along as a flag.
    const validationFrameworkEndpoints = this.validationFrameworkEndpoints(
      resolved.provider,
      settings
    )
    const probeResult =
      xaiAuthResult ??
      somaManagedAuthResult ??
      authResult ??
      (await validateProviderTarget(validationProvider, {
        fetchImpl: netFetchStandard,
        requireBridgeToolCall: framework.id === 'codex' && usesCompatibilityTransport,
        requireNativeResponsesCompatibility:
          !isXaiSubscriptionProvider(resolved.provider.type) &&
          requiresNativeResponsesCompatibility(resolved.provider, framework),
        frameworkEndpoints: validationFrameworkEndpoints
      }))
    const result = incompatibility
      ? {
          ...probeResult,
          frameworkIncompatible: true,
          // A verified endpoint pairs its success with the specific route mismatch; a failed probe
          // keeps its own actionable category message.
          ...(probeResult.ok ? { message: incompatibility } : {})
        }
      : probeResult

    if (
      resolved.storedId &&
      this.providerValidationGenerations.get(resolved.storedId) !== validationGeneration
    ) {
      return { ...result, applied: false }
    }
    if (
      healthPolicy === 'definitive-failures' &&
      (result.ok ||
        !(
          (result.category === 'auth' && (result.status === 401 || result.status === 403)) ||
          result.category === 'model-not-found'
        ))
    )
      return result
    if (!resolved.storedId) return result

    const latestSettings = await this.repository.getSettings()
    const stored = latestSettings.providers.find((provider) => provider.id === resolved.storedId)
    if (!stored) return { ...result, applied: false }
    const model =
      request.model ??
      (latestSettings.activeProviderId === stored.id ? latestSettings.activeModel : undefined)
    const latestResolved = this.resolveProvider(
      stored,
      model,
      resolved.provider.allowInsecureHttp === true
    )
    if (!this.sameValidationTarget(resolved.provider, latestResolved)) {
      return { ...result, applied: false }
    }

    const validationTarget: ProviderValidationTarget | undefined =
      isCodexSubscriptionProvider(resolved.provider.type) ||
      resolved.provider.type === 'claude-isolated'
        ? undefined
        : targetForValidationResult(result, {
            model: resolved.provider.model,
            endpoint: preferredEndpoint(
              resolved.provider.apiEndpoints ?? ['anthropic'],
              validationFrameworkEndpoints ?? ['anthropic', 'openai', 'responses']
            )
          })
    const validationPatch = buildProviderValidationPatch(stored, result, validationTarget)

    if (stored.type === 'claude-shared') {
      if (storedValidationTarget?.type !== 'claude-shared') {
        return { ...result, applied: false }
      }
      const applied = await this.repository.updateClaudeSharedValidationIfUnchanged(
        storedValidationTarget,
        settings.claudeSubscriptionProviderId,
        resolved.provider.model,
        validationPatch
      )
      return { ...result, applied }
    }

    const applied = await this.repository.updateProviderValidationIfTargetMatches(
      stored.id,
      (current, currentSettings) => {
        const currentModel =
          request.model ??
          (currentSettings.activeProviderId === current.id
            ? currentSettings.activeModel
            : undefined)
        return (
          this.providerValidationGenerations.get(current.id) === validationGeneration &&
          currentSettings.agentFrameworkId === settings.agentFrameworkId &&
          current.keyRef === expectedKeyRef &&
          (!result.ok ||
            (current.lastValidatedAt === storedValidationTarget?.lastValidatedAt &&
              isDeepStrictEqual(
                current.lastValidatedTarget,
                storedValidationTarget?.lastValidatedTarget
              ) &&
              isDeepStrictEqual(
                current.lastValidationFailure,
                storedValidationTarget?.lastValidationFailure
              ))) &&
          (healthPolicy !== 'definitive-failures' ||
            (current.lastValidatedAt === storedValidationTarget?.lastValidatedAt &&
              !(
                result.category === 'model-not-found' &&
                current.lastValidationFailure?.category === 'auth' &&
                current.lastValidationFailure.target === undefined
              ))) &&
          (current.configRevision ?? 0) === (storedValidationTarget?.configRevision ?? 0) &&
          this.sameValidationTarget(
            resolved.provider,
            this.resolveProvider(
              current,
              currentModel,
              resolved.provider.allowInsecureHttp === true
            )
          )
        )
      },
      result,
      validationTarget
    )
    return { ...result, applied }
  }

  async refreshProviderModels(
    request: RefreshProviderModelsRequest
  ): Promise<RefreshProviderModelsResult> {
    return this.modelCatalog.refresh(request)
  }

  resolveProviderApiEndpoints(provider: StoredProvider, activeModel?: string): ChatApiEndpoint[] {
    return this.runtimeProjection.resolveProviderApiEndpoints(provider, activeModel)
  }

  toProviderView(provider: StoredProvider, activeModel?: string): ProviderView {
    return this.runtimeProjection.toProviderView(provider, activeModel)
  }

  async isProviderKeyUsable(provider: StoredProvider): Promise<boolean> {
    if (isXaiSubscriptionProvider(provider.type)) return this.xai.isUsable()
    if (isSomaManagedProvider(provider.type)) {
      return Boolean(await this.options.getSomaManagedAccessToken?.().catch(() => undefined))
    }
    return this.auth.isProviderKeyUsable(provider)
  }

  resolveActiveModel(provider: StoredProvider | undefined, requested?: string): string | undefined {
    return this.runtimeProjection.resolveActiveModel(provider, requested)
  }

  // Produces an ephemeral backend input without mutating selection or entering authentication;
  // a persisted or explicitly required model must still exist in the current catalog.
  resolveRuntimeTarget(
    storedProvider: StoredProvider,
    selection: RuntimeProviderModelSelection,
    framework: { id: AgentFrameworkId; supportedApiTypes: readonly ChatApiEndpoint[] },
    options: Readonly<{ allowInsecureHttp?: boolean }> = {}
  ): ProviderRuntimeTarget {
    return this.runtimeProjection.resolveRuntimeTarget(
      storedProvider,
      selection,
      framework,
      options
    )
  }

  resolveRuntimeModelCatalog(
    storedProvider: StoredProvider,
    framework: { id: AgentFrameworkId; supportedApiTypes: readonly ChatApiEndpoint[] },
    options: Readonly<{ allowInsecureHttp?: boolean }> = {}
  ): ProviderRuntimeTarget[] {
    return this.runtimeProjection.resolveRuntimeModelCatalog(storedProvider, framework, options)
  }

  resolveRuntimeReasoningEffortProfile(
    storedProvider: StoredProvider,
    requestedModel?: string
  ): ReasoningEffortProfile {
    return this.runtimeProjection.resolveRuntimeReasoningEffortProfile(
      storedProvider,
      requestedModel
    )
  }

  resolveProvider(
    provider: StoredProvider,
    modelOverride?: string,
    allowInsecureHttp = false
  ): ResolvedProvider {
    return this.runtimeProjection.resolveProvider(provider, modelOverride, allowInsecureHttp)
  }

  private resolveDraft(draft: ProviderDraft, allowInsecureHttp = false): ResolvedProvider {
    return {
      ...resolveProviderDraft(draft),
      ...(allowInsecureHttp ? { allowInsecureHttp: true } : {})
    }
  }

  // The route-mismatch sentence for a provider the active framework cannot drive, or undefined
  // when the pairing works. Subscription providers never reach this (their auth-status check owns
  // the verdict), so no credential-specific branch is needed here.
  private frameworkIncompatibilityMessage(
    provider: ResolvedProvider,
    framework: ReturnType<typeof getAgentFramework>
  ): string | undefined {
    if (
      isProviderUsableByFramework(
        { apiEndpoints: provider.apiEndpoints, type: provider.type },
        framework
      )
    ) {
      return undefined
    }

    return `Not compatible with ${framework.displayName}: it needs ${framework.supportedApiTypes
      .map((endpoint) => ENDPOINT_PATHS[endpoint])
      .join(' or ')}, but this provider speaks ${providerEndpoints(provider)
      .map((endpoint) => ENDPOINT_PATHS[endpoint])
      .join(' or ')}. Change the API format or switch the agent framework.`
  }

  private resolveValidationTarget(
    request: ValidateProviderRequest,
    settings: StoredSettings
  ): { provider: ResolvedProvider; storedId?: string } | undefined {
    const allowInsecureHttp = request.allowInsecureHttp === true
    if (request.providerId) {
      const stored = settings.providers.find((provider) => provider.id === request.providerId)
      const model =
        request.model ??
        (settings.activeProviderId === stored?.id ? settings.activeModel : undefined)
      return stored
        ? {
            provider: this.resolveProvider(stored, model, allowInsecureHttp),
            storedId: stored.id
          }
        : undefined
    }
    if (request.draft) {
      return { provider: this.resolveDraft(request.draft, allowInsecureHttp) }
    }
    return undefined
  }

  private sameValidationTarget(left: ResolvedProvider, right: ResolvedProvider): boolean {
    return (
      left.type === right.type &&
      left.codexAuthMode === right.codexAuthMode &&
      left.codexTransport === right.codexTransport &&
      left.baseUrl === right.baseUrl &&
      left.openaiBaseUrl === right.openaiBaseUrl &&
      left.model === right.model &&
      left.key === right.key &&
      (left.apiEndpoints ?? []).join(',') === (right.apiEndpoints ?? []).join(',')
    )
  }

  private advanceProviderValidationGeneration(providerId: string): number {
    const generation = (this.providerValidationGenerations.get(providerId) ?? 0) + 1
    this.providerValidationGenerations.set(providerId, generation)
    return generation
  }

  private createProviderId(): string {
    return `p_${Date.now()}_${this.options.allocateSettingsIdSequence()}`
  }
}

const isXaiRecord = (provider: StoredProvider): boolean => isXaiSubscriptionProvider(provider.type)

export {
  CLAUDE_SHARED_DISCONNECTED_MESSAGE,
  ProviderAccountsModule,
  requiresNativeResponsesCompatibility
}
export type { ProviderAccountsModuleOptions, ProviderRuntimeTarget, RuntimeProviderModelSelection }
