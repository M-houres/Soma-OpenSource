import {
  SOMA_MANAGED_PROVIDER_ID,
  somaManagedProviderIdentity,
  type ProviderView
} from '../../../../shared/settings'
import { NO_ACTIVE_PROVIDER_MESSAGE } from '../../../../shared/run-error-classification'
import { useSettingsStore } from '@/stores/settings-store'

let pendingSetup: Promise<void> | undefined

const isManagedProvider = (provider: ProviderView): boolean =>
  provider.id === SOMA_MANAGED_PROVIDER_ID || provider.type === 'soma-managed'

export const providerRequiresSomaAccount = (
  provider: Pick<ProviderView, 'id' | 'type'> | undefined
): boolean => !provider || isManagedProvider(provider as ProviderView)

const setupManagedProvider = async (): Promise<void> => {
  const commerce = window.api?.somaCommerce
  if (!commerce?.getStatus || !commerce.listManagedModels) return

  const status = await commerce.getStatus()
  if (!status.configured || !status.reachable || !status.authenticated) return

  const models = await commerce.listManagedModels()
  if (models.length === 0) throw new Error(NO_ACTIVE_PROVIDER_MESSAGE)

  const initial = useSettingsStore.getState()
  if (!initial.isLoaded) {
    const loaded = await initial.load({ force: true })
    if (!loaded) return
  }

  const before = useSettingsStore.getState()
  let provider = before.providers.find(isManagedProvider)
  const availableModelKeys = new Set(models.map((model) => model.modelKey))
  const catalogLabels = Object.fromEntries(
    models.flatMap((model) => (model.displayName ? [[model.modelKey, model.displayName]] : []))
  )
  const labelsStale =
    provider !== undefined &&
    (Object.keys(provider.modelLabels ?? {}).length !== Object.keys(catalogLabels).length ||
      Object.entries(catalogLabels).some(
        ([modelKey, displayName]) => provider?.modelLabels?.[modelKey] !== displayName
      ))

  if (!provider) {
    await before.persistProvider({
      type: 'soma-managed',
      name: somaManagedProviderIdentity().name,
      apiEndpoints: ['openai'],
      model: models[0].modelKey
    })
    provider = useSettingsStore.getState().providers.find(isManagedProvider)
  } else if (!provider.model || !availableModelKeys.has(provider.model) || labelsStale) {
    await before.persistProvider({
      id: provider.id,
      type: 'soma-managed',
      name: somaManagedProviderIdentity().name,
      apiEndpoints: ['openai'],
      model:
        provider.model && availableModelKeys.has(provider.model)
          ? provider.model
          : models[0].modelKey
    })
    provider = useSettingsStore.getState().providers.find(isManagedProvider)
  }

  if (!provider) return

  const current = useSettingsStore.getState()
  const activeModel =
    current.activeProviderId === provider.id &&
    current.activeModel &&
    availableModelKeys.has(current.activeModel)
      ? current.activeModel
      : provider.model && availableModelKeys.has(provider.model)
        ? provider.model
        : models[0].modelKey

  if (current.activeProviderId !== provider.id || current.activeModel !== activeModel) {
    await current.setActiveProvider(provider.id, activeModel)
  }
}

// Idempotent across login events and startup refreshes. The underlying provider APIs remain intact;
// this only gives signed-in customers a usable managed model without an API-key setup step.
export const ensureSomaManagedModelProvider = (): Promise<void> => {
  if (pendingSetup) return pendingSetup
  pendingSetup = setupManagedProvider().finally(() => {
    pendingSetup = undefined
  })
  return pendingSetup
}
