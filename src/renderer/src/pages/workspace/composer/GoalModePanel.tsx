import { Check, Flag, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  parseSessionGoalCriteria,
  type SessionGoal,
  type SessionGoalCompletion
} from '../../../../../shared/session-goal'

export type GoalDraft = {
  objective: string
  successCriteria: string
  constraints: string
}

type GoalModePanelProps = {
  open: boolean
  goal: SessionGoal | undefined
  draft: GoalDraft
  disabled: boolean
  onChange: (draft: GoalDraft) => void
  onBlur: () => void
  onClose: () => void
  onRemove: () => void
  onComplete: (completion: SessionGoalCompletion) => void
}

const fieldClassName =
  'min-h-16 w-full resize-none rounded-lg border border-border-200 bg-bg-10 px-2.5 py-2 text-[12px] leading-5 text-text-100 outline-none transition-colors placeholder:text-text-300 focus:border-primary/50 disabled:cursor-not-allowed disabled:opacity-60'

export const GoalModePanel = ({
  open,
  goal,
  draft,
  disabled,
  onChange,
  onBlur,
  onClose,
  onRemove,
  onComplete
}: GoalModePanelProps): React.JSX.Element | null => {
  const { t } = useTranslation()
  const criteria = useMemo(() => {
    const parsed = parseSessionGoalCriteria(goal?.successCriteria)
    return parsed.length > 0 ? parsed : ['']
  }, [goal?.successCriteria])
  const goalKey = `${goal?.objective ?? ''}\u0000${goal?.successCriteria ?? ''}\u0000${goal?.status ?? ''}`
  const [checkState, setCheckState] = useState<{
    key: string
    checking: boolean
    evidence: string[]
  }>(() => ({ key: goalKey, checking: false, evidence: criteria.map(() => '') }))
  const state =
    checkState.key === goalKey
      ? checkState
      : { key: goalKey, checking: false, evidence: criteria.map(() => '') }

  if (!open) return null

  const update = (field: keyof GoalDraft, value: string): void => {
    onChange({ ...draft, [field]: value })
  }

  const completion = goal?.status === 'completed' ? goal.completion : undefined
  const allVerified = criteria.every((_, index) => (state.evidence[index] ?? '').trim().length > 0)

  const confirmCompletion = (): void => {
    if (!allVerified) return
    onComplete({
      verifiedAt: Date.now(),
      criteria: criteria.map((criterion, index) => ({
        criterion,
        evidence: (state.evidence[index] ?? '').trim()
      }))
    })
  }

  return (
    <section
      className="rounded-xl border border-primary/20 bg-primary/5 px-3 py-3"
      data-testid="composer-goal-panel"
      aria-label={t('Goal mode')}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[13px] font-semibold text-text-100">
            <Flag className="size-3.5 text-primary" aria-hidden="true" />
            {goal?.status === 'completed' ? t('Goal completed') : t('Goal mode')}
          </div>
          <p className="mt-0.5 text-xs leading-4 text-text-300">
            {t(
              'Set the outcome Soma should work toward. It will keep this goal across turns until you change or complete it.'
            )}
          </p>
        </div>
        <button
          type="button"
          className="flex size-7 shrink-0 items-center justify-center rounded-md text-text-300 transition-colors hover:bg-bg-200 hover:text-text-100 focus-visible:keyboard-focus"
          aria-label={t('Close goal panel')}
          data-testid="goal-close"
          onClick={onClose}
        >
          <X className="size-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-2.5">
        <label
          className="mb-1 block text-xs font-medium text-text-200"
          htmlFor="soma-goal-objective"
        >
          {t('Goal')}
        </label>
        <textarea
          id="soma-goal-objective"
          data-testid="goal-objective-input"
          className={fieldClassName}
          rows={2}
          value={draft.objective}
          disabled={disabled}
          placeholder={t('What should this research accomplish?')}
          onChange={(event) => update('objective', event.target.value)}
          onBlur={onBlur}
        />
      </div>

      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <div>
          <label
            className="mb-1 block text-xs font-medium text-text-200"
            htmlFor="soma-goal-success"
          >
            {t('Success criteria')}
          </label>
          <textarea
            id="soma-goal-success"
            data-testid="goal-success-criteria-input"
            className={fieldClassName}
            rows={2}
            value={draft.successCriteria}
            disabled={disabled}
            placeholder={t('How will you know it is done?')}
            onChange={(event) => update('successCriteria', event.target.value)}
            onBlur={onBlur}
          />
        </div>
        <div>
          <label
            className="mb-1 block text-xs font-medium text-text-200"
            htmlFor="soma-goal-constraints"
          >
            {t('Constraints')}
          </label>
          <textarea
            id="soma-goal-constraints"
            data-testid="goal-constraints-input"
            className={fieldClassName}
            rows={2}
            value={draft.constraints}
            disabled={disabled}
            placeholder={t('Time, data, methods, or scope limits')}
            onChange={(event) => update('constraints', event.target.value)}
            onBlur={onBlur}
          />
        </div>
      </div>

      {state.checking ? (
        <div
          className="mt-3 rounded-lg border border-primary/20 bg-bg-10 px-2.5 py-2.5"
          data-testid="goal-completion-check"
        >
          <p className="text-[12px] font-semibold text-text-100">{t('Completion check')}</p>
          <p className="mt-0.5 text-xs leading-4 text-text-300">
            {t(
              'Every success criterion needs concrete evidence before the goal can be marked complete.'
            )}
          </p>
          <div className="mt-2 space-y-2">
            {criteria.map((criterion, index) => (
              <div key={index}>
                <label
                  className="mb-1 block text-xs font-medium text-text-200"
                  htmlFor={`soma-goal-evidence-${index}`}
                >
                  {criterion || t('Overall outcome')}
                </label>
                <textarea
                  id={`soma-goal-evidence-${index}`}
                  data-testid={`goal-evidence-${index}`}
                  className="min-h-14 w-full resize-none rounded-lg border border-border-200 bg-bg-10 px-2.5 py-2 text-[12px] leading-5 text-text-100 outline-none transition-colors placeholder:text-text-300 focus:border-primary/50"
                  rows={2}
                  value={state.evidence[index] ?? ''}
                  placeholder={t('What proves this is done?')}
                  onChange={(event) => {
                    const next = [...state.evidence]
                    next[index] = event.target.value
                    setCheckState({ key: goalKey, checking: true, evidence: next })
                  }}
                />
              </div>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-end gap-1.5">
            <button
              type="button"
              className="flex h-7 items-center rounded-md px-2 text-xs text-text-300 transition-colors hover:bg-bg-200 hover:text-text-100"
              data-testid="goal-cancel-completion"
              onClick={() =>
                setCheckState({ key: goalKey, checking: false, evidence: state.evidence })
              }
            >
              {t('Back')}
            </button>
            <button
              type="button"
              className="flex h-7 items-center gap-1 rounded-md bg-primary px-2.5 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              data-testid="goal-confirm-completion"
              disabled={!allVerified}
              onClick={confirmCompletion}
            >
              <Check className="size-3.5" aria-hidden="true" />
              {t('Confirm completion')}
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <p className="max-w-[48rem] text-xs leading-4 text-text-300">
            {t(
              'Soma plans first, follows this goal across turns, and checks the success criteria before claiming completion.'
            )}
          </p>
          {goal ? (
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                className="flex h-7 items-center gap-1 rounded-md border border-border-200 px-2 text-xs text-text-200 transition-colors hover:bg-bg-200 hover:text-text-100 disabled:cursor-not-allowed disabled:opacity-50"
                data-testid="goal-complete"
                disabled={disabled || goal.status === 'completed'}
                onClick={() =>
                  setCheckState({ key: goalKey, checking: true, evidence: criteria.map(() => '') })
                }
              >
                <Check className="size-3.5" aria-hidden="true" />
                {goal.status === 'completed' ? t('Goal completed') : t('Mark complete')}
              </button>
              <button
                type="button"
                className="flex h-7 items-center rounded-md px-2 text-xs text-text-300 transition-colors hover:bg-bg-200 hover:text-red-500 disabled:cursor-not-allowed disabled:opacity-50"
                data-testid="goal-remove"
                disabled={disabled}
                onClick={onRemove}
              >
                {t('Remove goal')}
              </button>
            </div>
          ) : null}
        </div>
      )}

      {completion ? (
        <div
          className="mt-2 rounded-lg border border-primary/20 bg-bg-10 px-2.5 py-2"
          data-testid="goal-completion-record"
        >
          <p className="text-xs font-semibold text-text-100">{t('Completion verified')}</p>
          <ul className="mt-1 space-y-1">
            {completion.criteria.map((item, index) => (
              <li key={index} className="text-xs leading-4 text-text-300">
                <span className="font-medium text-text-200">
                  {item.criterion || t('Overall outcome')}
                </span>
                <span className="mx-1 text-primary" aria-hidden="true">
                  ·
                </span>
                <span>{item.evidence}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  )
}
