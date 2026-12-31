import { createContext } from 'react'

export type PreviewHeaderMetaValue = {
  meta: string | null
  setMeta: (text: string | null) => void
}

export const PreviewHeaderMetaContext = createContext<PreviewHeaderMetaValue | null>(null)
