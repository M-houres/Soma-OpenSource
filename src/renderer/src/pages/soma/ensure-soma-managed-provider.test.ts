// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ProviderView } from '../../../../shared/settings'
import { SOMA_MANAGED_PROVIDER_ID } from '../../../../shared/settings'
import { createInitialSettingsState, useSettingsStore } from '@/stores/settings-store'
import {
  ensureSomaManagedModelProvider,
  providerRequiresSomaAccount
} from './ensure-soma-managed-provider'

const managedProvider = (model: string): ProviderView =>
  ({
    id: SOMA_MANAGED_PROVIDER_ID,
    type: 'soma-managed',
    name: 'Soma 托管模型',
    apiEndpoints: ['openai'],
    model,
    models: [model]
  }) as ProviderView

const stubSignedInCommerce = (): void => {
  ;(window as unknown as { api: unknown }).api = {
    somaCommerce: {
      getStatus: vi.fn().mockResolvedValue({
        configured: true,
        reachable: true,
        authenticated: true
      }),
      listManagedModels: vi.fn().mockResolvedValue([
        { modelKey: 'deepseek-chat', displayName: 'DeepSeek Chat' },
        { modelKey: 'deepseek-reasoner', displayName: 'DeepSeek Reasoner' }
      ])
    }
  }
}

describe('ensureSomaManagedModelProvider', () => {
  beforeEach(() => {
    useSettingsStore.setState({ ...createInitialSettingsState(), isLoaded: true })
    delete (window as unknown as { api?: unknown }).api
  })

  it('creates and activates the managed provider after a signed-in startup', async () => {
    stubSignedInCommerce()
    const persistProvider = vi.fn(async () => {
      useSettingsStore.setState({ providers: [managedProvider('deepseek-chat')] })
      return SOMA_MANAGED_PROVIDER_ID
    })
    const setActiveProvider = vi.fn().mockResolvedValue(undefined)
    useSettingsStore.setState({ persistProvider, setActiveProvider })

    await ensureSomaManagedModelProvider()

    expect(persistProvider).toHaveBeenCalledWith({
      type: 'soma-managed',
      name: 'Soma 托管模型',
      apiEndpoints: ['openai'],
      model: 'deepseek-chat'
    })
    expect(setActiveProvider).toHaveBeenCalledWith(SOMA_MANAGED_PROVIDER_ID, 'deepseek-chat')
  })

  it('repairs a stale managed model and activates an available one', async () => {
    stubSignedInCommerce()
    const persistProvider = vi.fn(async () => {
      useSettingsStore.setState({ providers: [managedProvider('deepseek-reasoner')] })
      return SOMA_MANAGED_PROVIDER_ID
    })
    const setActiveProvider = vi.fn().mockResolvedValue(undefined)
    useSettingsStore.setState({
      providers: [managedProvider('retired-model')],
      activeProviderId: SOMA_MANAGED_PROVIDER_ID,
      activeModel: 'retired-model',
      persistProvider,
      setActiveProvider
    })

    await ensureSomaManagedModelProvider()

    expect(persistProvider).toHaveBeenCalledWith(
      expect.objectContaining({ id: SOMA_MANAGED_PROVIDER_ID, model: 'deepseek-chat' })
    )
    expect(setActiveProvider).toHaveBeenCalledWith(SOMA_MANAGED_PROVIDER_ID, 'deepseek-reasoner')
  })

  it('refreshes catalog display labels without replacing a valid active model', async () => {
    stubSignedInCommerce()
    const persistProvider = vi.fn(async () => {
      useSettingsStore.setState({
        providers: [
          {
            ...managedProvider('deepseek-chat'),
            models: ['deepseek-chat', 'deepseek-reasoner'],
            modelLabels: {
              'deepseek-chat': 'DeepSeek Chat',
              'deepseek-reasoner': 'DeepSeek Reasoner'
            }
          }
        ]
      })
      return SOMA_MANAGED_PROVIDER_ID
    })
    const setActiveProvider = vi.fn().mockResolvedValue(undefined)
    useSettingsStore.setState({
      providers: [managedProvider('deepseek-chat')],
      activeProviderId: SOMA_MANAGED_PROVIDER_ID,
      activeModel: 'deepseek-chat',
      persistProvider,
      setActiveProvider
    })

    await ensureSomaManagedModelProvider()

    expect(persistProvider).toHaveBeenCalledWith(
      expect.objectContaining({ id: SOMA_MANAGED_PROVIDER_ID, model: 'deepseek-chat' })
    )
    expect(setActiveProvider).not.toHaveBeenCalled()
  })

  it('does nothing when the account is not signed in or no models are available', async () => {
    const persistProvider = vi.fn()
    const setActiveProvider = vi.fn()
    useSettingsStore.setState({ persistProvider, setActiveProvider })
    ;(window as unknown as { api: unknown }).api = {
      somaCommerce: {
        getStatus: vi
          .fn()
          .mockResolvedValue({ configured: true, reachable: true, authenticated: false }),
        listManagedModels: vi.fn()
      }
    }

    await ensureSomaManagedModelProvider()

    expect(persistProvider).not.toHaveBeenCalled()
    expect(setActiveProvider).not.toHaveBeenCalled()
  })
})

describe('providerRequiresSomaAccount', () => {
  it('requires an account only when no provider or the Soma managed provider is active', () => {
    expect(providerRequiresSomaAccount(undefined)).toBe(true)
    expect(
      providerRequiresSomaAccount({ id: SOMA_MANAGED_PROVIDER_ID, type: 'soma-managed' })
    ).toBe(true)
    expect(providerRequiresSomaAccount({ id: 'custom', type: 'custom' })).toBe(false)
    expect(providerRequiresSomaAccount({ id: 'official', type: 'official' })).toBe(false)
  })
})
