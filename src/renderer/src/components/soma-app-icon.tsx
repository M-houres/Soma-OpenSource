import darkAppIconUrl from '@/assets/app-icon-dark.png'
import lightAppIconUrl from '@/assets/app-icon.png'
import { cn } from '@/lib/utils'
import { useThemeStore } from '@/stores/theme-store'

// Renderer-facing copy of the installed Soma app icon. Settings reads the same artwork from
// resources/ through main; the start surface uses this component so the brand mark matches the
// icon users see in the window and tray.
const SomaAppIcon = ({
  className,
  testId
}: {
  className?: string
  testId?: string
}): React.JSX.Element => {
  const resolvedTheme = useThemeStore((state) => state.resolvedTheme)

  return (
    <img
      src={resolvedTheme === 'dark' ? darkAppIconUrl : lightAppIconUrl}
      alt=""
      aria-hidden="true"
      draggable={false}
      data-testid={testId}
      className={cn('select-none', className)}
    />
  )
}

export { SomaAppIcon }
