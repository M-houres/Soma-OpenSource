import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { SomaCommercePublicConfig } from '../../../../shared/soma-commerce'
import { SomaPublicConfigContext } from './soma-public-config-context'

const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

export const SomaPublicConfigProvider = ({
  children
}: {
  children: React.ReactNode
}): React.JSX.Element => {
  const { t } = useTranslation()
  const [config, setConfig] = useState<SomaCommercePublicConfig>()
  const configRef = useRef<SomaCommercePublicConfig | undefined>(undefined)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string>()

  const refresh = useCallback(async (): Promise<void> => {
    // Keep the last verified configuration while refreshing. The account dialog refreshes this
    // configuration when it opens; clearing it would unmount public case details behind the modal
    // and break the "return to the same place after sign-in" journey.
    if (configRef.current === undefined) setLoading(true)
    setError(undefined)
    const api = window.api?.somaCommerce
    if (!api?.getPublicConfig) {
      setError(t('This build does not expose the Soma public configuration API.'))
      setLoading(false)
      return
    }
    try {
      const next = await api.getPublicConfig()
      configRef.current = next
      setConfig(next)
    } catch (loadError) {
      setError(errorMessage(loadError))
    } finally {
      setLoading(false)
    }
  }, [t])

  useEffect(() => {
    // Defer the first read by one microtask so the provider does not synchronously cascade state
    // during mount. The request itself keeps the last verified configuration on later refreshes.
    let cancelled = false
    void Promise.resolve().then(() => {
      if (!cancelled) void refresh()
    })
    return () => {
      cancelled = true
    }
  }, [refresh])

  const value = useMemo(
    () => ({ config, loading, error, refresh }),
    [config, error, loading, refresh]
  )

  return (
    <SomaPublicConfigContext.Provider value={value}>{children}</SomaPublicConfigContext.Provider>
  )
}
