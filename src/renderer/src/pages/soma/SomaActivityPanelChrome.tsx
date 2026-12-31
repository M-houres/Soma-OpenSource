import type { LucideIcon } from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'

import { cn } from '@/lib/utils'

export type SomaActivityTone = 'invite' | 'likes' | 'share'

export type ActivityTabItem = {
  id: SomaActivityTone
  label: ReactNode
  icon: LucideIcon
  badge?: string
}

const toneStyles: Record<SomaActivityTone, CSSProperties> = {
  invite: {
    '--soma-activity-accent': 'light-dark(#4f46e5, #818cf8)',
    '--soma-activity-text': 'light-dark(#4f46e5, #a5b4fc)',
    '--soma-activity-strong': 'light-dark(#4f46e5, #6366f1)',
    '--soma-activity-soft': 'light-dark(rgba(79, 70, 229, 0.08), rgba(99, 102, 241, 0.14))',
    '--soma-activity-glow': 'light-dark(rgba(147, 51, 234, 0.14), rgba(147, 51, 234, 0.22))'
  } as CSSProperties,
  likes: {
    '--soma-activity-accent': 'light-dark(#059669, #34d399)',
    '--soma-activity-text': 'light-dark(#047857, #6ee7b7)',
    '--soma-activity-strong': 'light-dark(#059669, #059669)',
    '--soma-activity-soft': 'light-dark(rgba(5, 150, 105, 0.08), rgba(52, 211, 153, 0.12))',
    '--soma-activity-glow': 'light-dark(rgba(13, 148, 136, 0.14), rgba(13, 148, 136, 0.22))'
  } as CSSProperties,
  share: {
    '--soma-activity-accent': 'light-dark(#be123c, #fb7185)',
    '--soma-activity-text': 'light-dark(#be123c, #fda4af)',
    '--soma-activity-strong': 'light-dark(#be123c, #e11d48)',
    '--soma-activity-soft': 'light-dark(rgba(190, 18, 60, 0.08), rgba(244, 63, 94, 0.14))',
    '--soma-activity-glow': 'light-dark(rgba(190, 18, 60, 0.14), rgba(225, 29, 72, 0.2))'
  } as CSSProperties
}

export const activityPrimaryButtonClassName =
  'h-9 rounded-[10px] border-transparent bg-[var(--soma-activity-strong)] text-white shadow-none hover:bg-[var(--soma-activity-strong)] hover:text-white hover:brightness-110 focus-visible:ring-[var(--soma-activity-soft)] disabled:pointer-events-none disabled:border-border-300 disabled:bg-bg-200 disabled:text-text-300 disabled:opacity-100'

export const activityInputClassName =
  'h-9 rounded-[10px] border-border-300 bg-bg-100/60 text-[14px] shadow-none placeholder:text-text-300 focus-visible:border-[var(--soma-activity-accent)] focus-visible:ring-[var(--soma-activity-soft)]'

export const activityToneStyle = (tone: SomaActivityTone): CSSProperties => toneStyles[tone]

export const ActivityPanel = ({
  tone,
  children,
  className
}: {
  tone: SomaActivityTone
  children: ReactNode
  className?: string
}): React.JSX.Element => (
  <div
    data-soma-activity={tone}
    style={toneStyles[tone]}
    className={cn('flex h-full min-h-0 flex-col bg-bg-000', className)}
  >
    {children}
  </div>
)

export const ActivityTabs = ({
  tabs,
  active,
  onChange,
  onKeyDown,
  label
}: {
  tabs: ActivityTabItem[]
  active: SomaActivityTone
  onChange: (tab: SomaActivityTone) => void
  onKeyDown?: React.KeyboardEventHandler<HTMLDivElement>
  label: string
}): React.JSX.Element => (
  <div
    role="tablist"
    aria-label={label}
    onKeyDown={onKeyDown}
    className="inline-flex max-w-[calc(100%_-_48px)] gap-1 overflow-x-auto rounded-xl border border-border-300/80 bg-bg-100/70 p-1 [scrollbar-width:none]"
  >
    {tabs.map((tab) => {
      const selected = tab.id === active
      const Icon = tab.icon
      return (
        <button
          key={tab.id}
          id={`soma-activity-tab-${tab.id}`}
          type="button"
          role="tab"
          aria-selected={selected}
          aria-controls="soma-activity-panel"
          tabIndex={selected ? 0 : -1}
          onClick={() => onChange(tab.id)}
          className={cn(
            'relative inline-flex h-[34px] shrink-0 items-center gap-2 whitespace-nowrap rounded-[9px] py-0 pl-2.5 pr-3.5 text-[14px] font-semibold outline-none transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--soma-activity-accent)] max-[560px]:gap-1.5 max-[560px]:pl-2 max-[560px]:pr-2.5',
            selected
              ? 'bg-bg-000 text-text-000 shadow-[0_1px_2px_rgba(0,0,0,0.12),0_0_0_1px_var(--border)]'
              : 'text-text-300 hover:bg-bg-200 hover:text-text-000'
          )}
        >
          <span
            className={cn(
              'grid size-[22px] shrink-0 place-items-center rounded-[7px] transition-colors max-[560px]:hidden',
              selected ? 'bg-[var(--soma-activity-strong)] text-white' : 'bg-bg-200 text-text-300'
            )}
            aria-hidden="true"
          >
            <Icon className="size-3" />
          </span>
          <span data-soma-activity-tab-label>{tab.label}</span>
          {tab.badge ? (
            <span
              data-soma-activity-tab-badge
              className="inline-flex h-4 shrink-0 items-center rounded-full bg-[#ff4d4f] px-1.5 text-xs font-semibold leading-4 text-white shadow-[0_0_0_2px_var(--bg-000)]"
              aria-hidden="true"
            >
              {tab.badge}
            </span>
          ) : null}
        </button>
      )
    })}
  </div>
)

export const ActivityHero = ({
  icon: Icon,
  eyebrow,
  title,
  description,
  tabs
}: {
  icon: LucideIcon
  eyebrow?: ReactNode
  title: ReactNode
  description?: ReactNode
  tabs?: ReactNode
}): React.JSX.Element => (
  <header
    className="relative shrink-0 overflow-hidden border-b border-border-300/80 px-7 pb-6 pt-[18px] max-[560px]:px-[18px] max-[560px]:pb-5 max-[560px]:pt-4"
    style={{
      background:
        'radial-gradient(90% 140% at 100% 0%, var(--soma-activity-glow) 0%, transparent 60%), linear-gradient(180deg, var(--soma-activity-soft) 0%, transparent 100%)'
    }}
  >
    {tabs}
    <div className="mt-[22px] flex items-center gap-6">
      <div className="min-w-0 flex-1">
        {eyebrow ? (
          <p className="text-xs font-semibold uppercase leading-[18px] tracking-[0.14em] text-[var(--soma-activity-text)]">
            {eyebrow}
          </p>
        ) : null}
        <h2 className="mt-1.5 text-[22px] font-bold leading-[30px] tracking-normal text-text-000">
          {title}
        </h2>
        {description ? (
          <p className="mt-1.5 line-clamp-2 min-h-[44px] text-[14px] leading-[22px] text-text-300">
            {description}
          </p>
        ) : null}
      </div>
      <div
        className="grid size-[72px] shrink-0 place-items-center rounded-[22px] text-white max-[560px]:hidden"
        style={{
          background:
            'linear-gradient(140deg, var(--soma-activity-accent) 0%, var(--soma-activity-strong) 100%)',
          boxShadow:
            '0 12px 28px var(--soma-activity-glow), inset 0 1px 0 rgba(255, 255, 255, 0.28)',
          transform: 'rotate(-8deg)'
        }}
        aria-hidden="true"
      >
        <Icon className="size-7" />
      </div>
    </div>
  </header>
)

export const ActivityBody = ({
  children,
  className
}: {
  children: ReactNode
  className?: string
}): React.JSX.Element => (
  <div className="relative flex min-h-0 flex-1 flex-col">
    <div
      id="soma-activity-panel"
      role="tabpanel"
      tabIndex={-1}
      className={cn(
        'flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-7 pb-5 pt-4 outline-none [scrollbar-width:thin] [&>*]:shrink-0 max-[560px]:px-[18px] max-[560px]:pb-5 max-[560px]:pt-[18px]',
        className
      )}
    >
      {children}
    </div>
  </div>
)

export const ActivityAccentCard = ({
  children,
  className
}: {
  children: ReactNode
  className?: string
}): React.JSX.Element => (
  <div
    className={cn('rounded-[14px] border border-border-300/80 bg-bg-000', className)}
    style={{
      backgroundImage:
        'radial-gradient(120% 120% at 100% 100%, var(--soma-activity-soft) 0%, transparent 70%)'
    }}
  >
    {children}
  </div>
)

export const ActivityTierGrid = ({
  columns,
  children
}: {
  columns: 2 | 3
  children: ReactNode
}): React.JSX.Element => (
  <div
    className={cn(
      'grid grid-cols-1 gap-3 min-[560px]:grid-cols-2',
      columns === 3 && 'min-[560px]:grid-cols-3'
    )}
  >
    {children}
  </div>
)

export const ActivityTier = ({
  label,
  points,
  unit,
  note,
  locale
}: {
  label: ReactNode
  points: number
  unit: ReactNode
  note?: ReactNode
  locale: string
}): React.JSX.Element => (
  <div className="min-w-0 rounded-[14px] border border-border-300/80 bg-bg-000 px-4 py-[14px]">
    <span className="block text-[12px] leading-[18px] text-text-300">{label}</span>
    <p className="mt-0.5 flex items-baseline gap-1.5 text-[28px] font-bold leading-9 tracking-normal text-[var(--soma-activity-text)] [font-variant-numeric:tabular-nums]">
      +{Math.max(0, points).toLocaleString(locale)}
      <span className="text-[12px] font-semibold leading-5 text-text-300">{unit}</span>
    </p>
    {note ? <p className="mt-1 text-[12px] leading-[18px] text-text-300">{note}</p> : null}
  </div>
)

export const ActivitySteps = ({
  steps
}: {
  steps: Array<{ title: ReactNode; description: ReactNode }>
}): React.JSX.Element => (
  <ol className="relative m-0 grid grid-cols-1 gap-4 p-0 [list-style:none] min-[560px]:grid-cols-3">
    <span
      aria-hidden="true"
      className="pointer-events-none absolute top-[13px] hidden h-px min-[560px]:block"
      style={{
        left: 14,
        right: 'calc(33.333% - 14px)',
        background: 'linear-gradient(90deg, var(--soma-activity-accent) 0%, var(--border) 100%)'
      }}
    />
    {steps.map((step, index) => (
      <li key={index} className="relative min-w-0">
        <span
          className="relative z-10 grid size-7 place-items-center rounded-full border bg-bg-000 text-[12px] font-bold leading-5 text-[var(--soma-activity-text)]"
          style={{
            borderColor: 'var(--soma-activity-accent)',
            boxShadow: '0 0 0 4px var(--bg-000)'
          }}
        >
          {index + 1}
        </span>
        <strong className="mt-2.5 block text-[14px] font-semibold leading-[22px] text-text-000">
          {step.title}
        </strong>
        <p className="mt-0.5 text-[12px] leading-[18px] text-text-300">{step.description}</p>
      </li>
    ))}
  </ol>
)

export const ActivityHistory = ({
  icon: Icon,
  title,
  action,
  children,
  className
}: {
  icon?: LucideIcon
  title: ReactNode
  action?: ReactNode
  children: ReactNode
  className?: string
}): React.JSX.Element => (
  <div className={cn('border-t border-border-300/80 pt-2', className)}>
    <div className="flex min-h-6 items-center gap-2 text-[12px] font-semibold leading-5 text-text-200">
      {Icon ? <Icon className="size-3.5 shrink-0 text-text-300" aria-hidden="true" /> : null}
      <span className="min-w-0">{title}</span>
      {action ? <span className="ml-auto shrink-0">{action}</span> : null}
    </div>
    <div className="mt-2.5 max-h-[168px] overflow-auto py-1 text-[12px] leading-[18px]">
      {children}
    </div>
  </div>
)

export const ActivityEmptyHistory = ({ children }: { children: ReactNode }): React.JSX.Element => (
  <span className="block py-2 text-center text-text-300">{children}</span>
)
