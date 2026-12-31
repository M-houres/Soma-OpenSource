import { inlineNoticeClassName } from '@/components/ui/notice-chrome'
/* Hallmark · pre-emit critique: P5 H5 E5 S5 R5 V4 · slop: pass */
import { AlertTriangle, ArrowLeft, ArrowUpRight, Check, Copy, Download, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { useNavigationStore } from '@/stores/navigation-store'
import {
  cancelSomaGlobalSkillDraft,
  queueSomaGlobalSkillDraft
} from '@/pages/soma/soma-global-skill-draft'
import { somaSpecialistDetail } from '@/pages/soma/soma-specialist-detail'
import {
  somaSpecialistName,
  somaSpecialistSummary
} from '@/pages/soma/soma-specialist-presentation'
import { presentSomaConnectorIdName, presentSomaSkillIdName } from '@/pages/soma/resource-catalog'
import { isSomaSpecialistExclusiveSkillId } from '@/pages/soma/soma-specialist-skill-presentation'
import {
  SOMA_DETAIL_ACTION_ROW_CLASS,
  SOMA_DETAIL_BACK_BUTTON_CLASS,
  SOMA_DETAIL_BODY_TEXT_CLASS,
  SOMA_DETAIL_COLUMN_CLASS,
  SOMA_DETAIL_HEADER_CLASS,
  SOMA_DETAIL_META_CLASS,
  SOMA_DETAIL_SECTION_CLASS,
  SOMA_DETAIL_SECTION_TITLE_CLASS,
  SOMA_DETAIL_SUMMARY_CLASS,
  SOMA_DETAIL_TAG_CLASS,
  SOMA_DETAIL_TITLE_CLASS
} from '@/pages/soma/soma-detail-layout'
import { SettingsToggle } from './SettingsLayout'
import { SpecialistRuntimeFacts } from './SpecialistRuntimeFacts'
import type { MarketplaceSpecialistListing } from '../../../../shared/specialist-marketplace'
import type { SpecialistListItem } from '../../../../shared/specialist'
import { SpecialistAppearancePicker } from './SpecialistAppearancePicker'

type MarketplaceSpecialist = Extract<SpecialistListItem, { kind: 'custom' }> & {
  origin: 'marketplace'
}

type Props = {
  specialist: MarketplaceSpecialist
  update?: MarketplaceSpecialistListing
  sourceMissing: boolean
  disabled?: boolean
  appearance?: 'settings' | 'library'
  onBack: () => void
  backLabel?: string
  onAppearanceChange: (patch: { iconKey?: string; colorKey?: string }) => Promise<void>
  onToggle: () => void
  onDuplicate?: () => void
  onUpdate: () => void
  onUninstall?: () => void
}

const MarketplaceManagedSpecialistDetail = ({
  specialist,
  update,
  sourceMissing,
  disabled,
  appearance = 'settings',
  onBack,
  backLabel,
  onAppearanceChange,
  onToggle,
  onDuplicate,
  onUpdate,
  onUninstall
}: Props): React.JSX.Element => {
  const { t } = useTranslation()
  const skillIds =
    specialist.capabilityMode === 'selected'
      ? specialist.selectedCapabilities.skillIds
      : specialist.fullAccess.excludedSkillIds
  const connectorIds =
    specialist.capabilityMode === 'selected'
      ? specialist.selectedCapabilities.connectorIds
      : specialist.fullAccess.excludedConnectorIds
  const expertProvidedSkillCount = skillIds.filter(isSomaSpecialistExclusiveSkillId).length
  const skillLabel = specialist.capabilityMode === 'full' ? t('Excluded Skills') : t('Skills')
  const connectorLabel =
    specialist.capabilityMode === 'full' ? t('Excluded Connectors') : t('Connectors')
  const displayName = somaSpecialistName(specialist.id, specialist.displayName ?? specialist.name)
  const displayDescription = somaSpecialistSummary(specialist.id, specialist.description)
  const detail = somaSpecialistDetail(specialist.id)
  const suitableFor = detail?.suitableFor ?? []
  const openGlobalResearchDraft = useNavigationStore((state) => state.openGlobalResearchDraft)
  const startResearch = (question?: string): void => {
    const intent = queueSomaGlobalSkillDraft({
      specialistId: specialist.id,
      ...(question ? { leadText: question } : {})
    })
    if (!openGlobalResearchDraft('user')) cancelSomaGlobalSkillDraft(intent.requestId)
  }

  return (
    <div className={appearance === 'library' ? 'pb-5' : 'p-5'}>
      {/*
       * Hallmark · component: managed-package detail · genre: workbench · theme: project tokens
       * states: default · hover · focus · disabled · update-available · destructive handoff
       * hierarchy: identity/status → safe controls → read-only content → package actions
       * motion: existing control transitions only · slop: pass
       */}
      <div className={SOMA_DETAIL_COLUMN_CLASS}>
        <div className="flex min-h-8 min-w-0 items-center">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={SOMA_DETAIL_BACK_BUTTON_CLASS}
            onClick={onBack}
          >
            <ArrowLeft data-icon="inline-start" aria-hidden="true" />
            {backLabel ?? t('Back')}
          </Button>
        </div>

        <header className={SOMA_DETAIL_HEADER_CLASS}>
          <SpecialistAppearancePicker
            name={displayName}
            iconKey={specialist.iconKey}
            colorKey={specialist.colorKey}
            disabled={disabled}
            onChange={onAppearanceChange}
          />
          <div className="mt-5 min-w-0">
            <div className={SOMA_DETAIL_META_CLASS}>
              <span>{t('Research specialists')}</span>
              <span aria-hidden="true" className="text-text-000/20">
                ·
              </span>
              <span>{t('Installed', { context: 'specialists' })}</span>
              <span aria-hidden="true" className="text-text-000/20">
                ·
              </span>
              <span>
                {t('Version {{version}}', { version: specialist.packageVersion ?? '0.1.0' })}
              </span>
              {update?.updateAvailable ? (
                <>
                  <span aria-hidden="true" className="text-text-000/20">
                    ·
                  </span>
                  <span className="text-primary/80">{t('Update available')}</span>
                </>
              ) : null}
            </div>
            <h2 className={SOMA_DETAIL_TITLE_CLASS}>{displayName}</h2>
            {displayDescription ? (
              <p className={SOMA_DETAIL_SUMMARY_CLASS}>{displayDescription}</p>
            ) : null}
          </div>

          <div className={SOMA_DETAIL_ACTION_ROW_CLASS}>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              disabled={disabled || !onUninstall}
              onClick={onUninstall}
            >
              <Trash2 data-icon="inline-start" aria-hidden="true" />
              {t('Uninstall')}
            </Button>
            <div className="flex h-8 items-center gap-2 rounded-md border border-border-300/70 px-2.5">
              <span className="text-[12px] text-muted-foreground">
                {specialist.enabled ? t('Enabled') : t('Disabled')}
              </span>
              <SettingsToggle
                enabled={specialist.enabled}
                disabled={disabled}
                aria-label={t('Toggle {{name}}', {
                  name: displayName
                })}
                onToggle={onToggle}
              />
            </div>
            <Button
              type="button"
              size="sm"
              data-testid="specialist-start-research"
              onClick={() => startResearch()}
            >
              {t('For new research')}
              <ArrowUpRight data-icon="inline-end" aria-hidden="true" />
            </Button>
          </div>
        </header>

        {sourceMissing ? (
          <div className={`${inlineNoticeClassName} mt-6 block`}>
            <div className="flex items-start gap-2">
              <AlertTriangle
                className="mt-0.5 size-4 shrink-0 text-status-warning-foreground dark:text-status-warning-dark-foreground"
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-medium text-foreground">{t('Updates unavailable')}</p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {t('This Specialist remains installed. Reconnect to check for updates.')}
                </p>
              </div>
            </div>
          </div>
        ) : (
          <p className="mt-6 border-l-2 border-border-300/60 pl-3 text-[12.5px] leading-5 text-text-000/50">
            {t(
              'This Specialist is installed as a read-only package. Create an editable copy to change its instructions or capabilities.'
            )}
          </p>
        )}

        <div className="pt-8">
          {suitableFor.length > 0 ? (
            <section className="min-w-0">
              <h2 className={SOMA_DETAIL_SECTION_TITLE_CLASS}>{t('Suitable questions')}</h2>
              <ul className="mt-4 grid max-w-[680px] gap-2">
                {suitableFor.map((item) => (
                  <li
                    key={item}
                    className="flex gap-2 text-[13.5px] leading-[22px] text-text-000/75"
                  >
                    <Check className="mt-1 size-3.5 shrink-0 text-primary" aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section className={suitableFor.length > 0 ? SOMA_DETAIL_SECTION_CLASS : 'min-w-0'}>
            <h2 className={SOMA_DETAIL_SECTION_TITLE_CLASS}>{t('How it works')}</h2>
            <p className={SOMA_DETAIL_BODY_TEXT_CLASS}>
              {t(
                'It first clarifies the study question and data constraints, then calls the Skills and data connectors bound to this Specialist. Data sources, analysis steps, and conclusions stay in the conversation so you can review and change the scope before sending.'
              )}
            </p>
          </section>

          {detail && detail.examples.length > 0 ? (
            <section className={SOMA_DETAIL_SECTION_CLASS}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <h2 className={SOMA_DETAIL_SECTION_TITLE_CLASS}>{t('Example questions')}</h2>
                <p className="max-w-[38ch] text-right text-xs leading-5 text-text-000/45">
                  {t('Click a question to select this Specialist and stage it in a new study.')}
                </p>
              </div>
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                {detail.examples.map((example, index) => (
                  <button
                    key={example}
                    type="button"
                    data-testid={`specialist-example-${index}`}
                    onClick={() => startResearch(example)}
                    className="group flex items-start justify-between gap-3 rounded-lg border border-border-300/60 px-3 py-2 text-left text-[12.5px] leading-5 text-text-000/80 transition-colors hover:bg-bg-200/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25"
                  >
                    <span>{example}</span>
                    <ArrowUpRight
                      className="mt-0.5 size-3.5 shrink-0 text-text-000/30 transition-colors group-hover:text-text-000/70"
                      aria-hidden="true"
                    />
                  </button>
                ))}
              </div>
            </section>
          ) : null}

          {update?.updateAvailable ? (
            <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-y border-border-300/50 py-4">
              <div>
                <p className="text-[13px] font-medium text-text-000/80">{t('Update available')}</p>
                <p className="mt-0.5 text-[12px] text-text-000/45">
                  {t('Update from v{{current}} to v{{incoming}}', {
                    current: specialist.packageVersion ?? '0.1.0',
                    incoming: update.version
                  })}
                </p>
              </div>
              <Button type="button" size="sm" onClick={onUpdate}>
                <Download data-icon="inline-start" aria-hidden="true" />
                {t('Update Specialist')}
              </Button>
            </div>
          ) : null}

          <SpecialistRuntimeFacts />

          <section className={SOMA_DETAIL_SECTION_CLASS}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className={SOMA_DETAIL_SECTION_TITLE_CLASS}>{t('Capabilities')}</h2>
              <span className="text-xs text-text-000/45">
                {specialist.capabilityMode === 'full'
                  ? t('Full access')
                  : t('Selected capabilities')}
              </span>
            </div>
            <div className="mt-5 grid gap-x-8 gap-y-5 sm:grid-cols-2">
              <div className="min-w-0">
                <p className="text-[12px] font-medium leading-5 text-text-000/55">
                  {skillLabel}
                  {skillIds.length > 0 ? (
                    <span className="ml-1.5 font-normal tabular-nums text-text-000/38">
                      {skillIds.length}
                    </span>
                  ) : null}
                </p>
                {expertProvidedSkillCount > 0 ? (
                  <p className="mt-1 text-xs leading-4 text-text-000/42">
                    {t('{{value}} provided by this Specialist', {
                      value: expertProvidedSkillCount
                    })}
                  </p>
                ) : null}
                {skillIds.length > 0 ? (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {skillIds.map((skillId) => (
                      <span
                        key={skillId}
                        className={SOMA_DETAIL_TAG_CLASS}
                        title={
                          isSomaSpecialistExclusiveSkillId(skillId)
                            ? t('Provided by this Specialist')
                            : undefined
                        }
                      >
                        {presentSomaSkillIdName(skillId)}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="mt-1 text-xs text-text-000/45">{t('None')}</p>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-[12px] font-medium leading-5 text-text-000/55">
                  {connectorLabel}
                </p>
                {connectorIds.length > 0 ? (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {connectorIds.map((connectorId) => (
                      <span key={connectorId} className={SOMA_DETAIL_TAG_CLASS}>
                        {presentSomaConnectorIdName(connectorId)}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="mt-1 text-xs text-text-000/45">{t('None')}</p>
                )}
              </div>
            </div>
          </section>
        </div>

        <div className="mt-8 flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={disabled || !onDuplicate}
            onClick={onDuplicate}
          >
            <Copy data-icon="inline-start" aria-hidden="true" />
            {t('Create editable copy')}
          </Button>
        </div>
      </div>
    </div>
  )
}

export { MarketplaceManagedSpecialistDetail }
