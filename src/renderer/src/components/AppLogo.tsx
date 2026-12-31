import type { ComponentPropsWithoutRef } from 'react'

import darkLogoUrl from '@/assets/logo-dark.png'
import darkMarkUrl from '@/assets/logo-mark-dark.png'
import lightMarkUrl from '@/assets/logo-mark.png'
import lightLogoUrl from '@/assets/logo.png'
import { useThemeStore } from '@/stores/theme-store'

type AppLogoProps = Omit<ComponentPropsWithoutRef<'img'>, 'src'> & {
  // `tile` keeps the padded app tile for large surfaces. `mark` is the trimmed glyph used where the
  // logo is rendered at 16-28 px, so the stroke and the accent dot stay legible.
  variant?: 'tile' | 'mark'
}

// The single renderer-facing Soma logo. Consumers only describe presentation (size, class,
// accessible name); the effective General > Theme decides the asset here. Reading resolvedTheme is
// important: it covers both an explicit Light/Dark choice and live OS changes while following System.
const AppLogo = ({ alt = '', variant = 'tile', ...props }: AppLogoProps): React.JSX.Element => {
  const resolvedTheme = useThemeStore((state) => state.resolvedTheme)
  const dark = resolvedTheme === 'dark'
  const src =
    variant === 'mark' ? (dark ? darkMarkUrl : lightMarkUrl) : dark ? darkLogoUrl : lightLogoUrl

  return <img {...props} src={src} alt={alt} />
}

export { AppLogo }
export type { AppLogoProps }
