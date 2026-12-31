import darkGeneMarkUrl from '@/assets/gene-mark-dark.svg'
import lightGeneMarkUrl from '@/assets/gene-mark.svg'
import { cn } from '@/lib/utils'
import { useThemeStore } from '@/stores/theme-store'

// Transparent Soma gene mark, derived from the installed app icon without its tile.
// Use it wherever the brand is rendered inline (title bar, navigation, empty state).
const SomaGeneMark = ({
  className,
  testId
}: {
  className?: string
  testId?: string
}): React.JSX.Element => {
  const resolvedTheme = useThemeStore((state) => state.resolvedTheme)

  return (
    <img
      src={resolvedTheme === 'dark' ? darkGeneMarkUrl : lightGeneMarkUrl}
      alt=""
      aria-hidden="true"
      draggable={false}
      data-testid={testId}
      className={cn('select-none object-contain', className)}
    />
  )
}

export { SomaGeneMark }
