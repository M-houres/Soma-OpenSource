import { createContext, useContext } from 'react'

import type { SomaCommercePublicConfig } from '../../../../shared/soma-commerce'

export type SomaPublicConfigContextValue = Readonly<{
  config: SomaCommercePublicConfig | undefined
  loading: boolean
  error: string | undefined
  refresh: () => Promise<void>
}>

export const SomaPublicConfigContext = createContext<SomaPublicConfigContextValue>({
  config: undefined,
  loading: false,
  error: undefined,
  refresh: async () => undefined
})

export const useSomaPublicConfig = (): SomaPublicConfigContextValue =>
  useContext(SomaPublicConfigContext)
