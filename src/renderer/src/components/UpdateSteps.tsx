import { Check } from 'lucide-react'

import { cn } from '@/lib/utils'
import type { UpdateStepIndex } from './update-step-index'

type UpdateStepsProps = {
  activeIndex: UpdateStepIndex
  labels: readonly [string, string, string]
  ariaLabel: string
}

// A compact three-step rail replaces the implicit "guess what happens next" of the old dialog:
// one glance shows the finished step, the current step, and what the app will do next.
export const UpdateSteps = ({
  activeIndex,
  labels,
  ariaLabel
}: UpdateStepsProps): React.JSX.Element => (
  <ol aria-label={ariaLabel} className="flex items-center gap-1.5">
    {labels.map((label, index) => {
      const done = index < activeIndex
      const current = index === activeIndex
      return (
        <li
          key={label}
          aria-current={current ? 'step' : undefined}
          className={cn(
            'flex min-w-0 items-center gap-1.5',
            index === labels.length - 1 ? 'shrink-0' : 'flex-1'
          )}
        >
          <span
            className={cn(
              'grid size-5 shrink-0 place-items-center rounded-full border text-xs font-semibold tabular-nums',
              done && 'border-primary/30 bg-primary/15 text-primary',
              current && 'border-primary bg-primary text-primary-foreground',
              !done && !current && 'border-border bg-muted text-muted-foreground'
            )}
          >
            {done ? <Check className="size-3" aria-hidden="true" /> : index + 1}
          </span>
          <span
            className={cn(
              'truncate text-xs leading-4',
              current ? 'font-medium text-foreground' : 'text-muted-foreground'
            )}
          >
            {label}
          </span>
          {index < labels.length - 1 ? (
            <span className="h-px min-w-2 flex-1 bg-border" aria-hidden="true" />
          ) : null}
        </li>
      )
    })}
  </ol>
)
