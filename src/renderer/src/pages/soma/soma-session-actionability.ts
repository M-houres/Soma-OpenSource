import { createContext, useContext } from 'react'

export type SomaSessionActionability = Readonly<{
  canMutate: boolean
  canDelete: boolean
}>

const DEFAULT_SOMA_SESSION_ACTIONABILITY: SomaSessionActionability = {
  canMutate: true,
  canDelete: true
}

export const SomaSessionActionabilityContext = createContext<SomaSessionActionability>(
  DEFAULT_SOMA_SESSION_ACTIONABILITY
)

export const useSomaSessionActionability = (): SomaSessionActionability =>
  useContext(SomaSessionActionabilityContext)
