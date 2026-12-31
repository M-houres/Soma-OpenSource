import { Eye, EyeOff, LoaderCircle, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ErrorNotice } from '@/components/error-notice'
import { Button } from '@/components/ui/button'
import * as Dialog from '@/components/ui/dialog'
import {
  dialogBodyClassName,
  dialogCloseButtonClassName,
  dialogDescriptionClassName,
  dialogFooterClassName,
  dialogHeaderClassName,
  dialogOverlayClassName,
  dialogPanelClassName,
  dialogTitleClassName
} from '@/components/ui/dialog-chrome'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select'
import {
  selectFrameworkApiEndpoints,
  selectFrameworkDisplayName,
  useSettingsStore
} from '@/stores/settings-store'
import { customProviderRequiresKey } from '../../../../shared/provider-base-url'
import { isProviderUsableByFramework } from '../../../../shared/settings'
import type { UpsertProviderRequest } from '../../../../shared/settings'
import { ProviderKindIcon } from '../settings/provider-icons'
import {
  createEmptyProviderFormValue,
  defaultCustomApiEndpoint,
  getProviderFormErrors,
  hasProviderFormErrors,
  providerFormApiEndpoints,
  providerFormTokenLimits,
  type ProviderFormErrors,
  type ProviderFormValue
} from '../settings/provider-form-value'
import { describeValidation, localizeProviderResourceMessage } from '../settings/validation-message'

// Name the protocol and its literal path, matching the full provider form. These identifiers stay
// untranslated so they remain easy to match against a gateway's own documentation.
const API_FORMAT_LABELS: Record<ProviderFormValue['apiEndpoint'], string> = {
  openai: 'Chat Completions (/v1/chat/completions)',
  anthropic: 'Messages (/v1/messages)',
  responses: 'Responses (/v1/responses)'
}

// Derive a readable provider name without adding another required field to the quick flow. The name
// is only a local label; the user can rename the provider later in Settings.
const providerNameFromBaseUrl = (baseUrl: string, fallback: string): string => {
  try {
    const name = new URL(baseUrl).host
    return name ? name.slice(0, 128) : fallback
  } catch {
    return fallback
  }
}

const toUpsertRequest = (value: ProviderFormValue, name: string): UpsertProviderRequest => ({
  type: 'custom',
  name,
  baseUrl: value.baseUrl.trim(),
  model: value.model.trim(),
  apiEndpoints: providerFormApiEndpoints(value),
  supportsImageInput: value.supportsImageInput,
  reasoningEffortPreset: value.reasoningEffortPreset,
  reasoningEffortTransport: value.reasoningEffortTransport,
  ...providerFormTokenLimits(value),
  key: value.key.trim() || undefined
})

type ComposerByoApiDialogProps = Readonly<{
  open: boolean
  onOpenChange: (open: boolean) => void
  // Called after the provider is saved, activated, and usable in the current framework.
  onConfigured: (providerId: string, model: string) => void
}>

// A compact "bring your own API" form opened from the composer model picker. It deliberately reuses
// the Settings validation/save path (so connection tests and credential storage stay identical)
// without making the user leave the new-research page.
const ComposerByoApiDialog = ({
  open,
  onOpenChange,
  onConfigured
}: ComposerByoApiDialogProps): React.JSX.Element => (
  <Dialog.Root open={open} onOpenChange={onOpenChange}>
    <Dialog.Portal>
      <Dialog.Overlay className={dialogOverlayClassName} />
      {open ? (
        <ComposerByoApiDialogBody
          key="open"
          onOpenChange={onOpenChange}
          onConfigured={onConfigured}
        />
      ) : null}
    </Dialog.Portal>
  </Dialog.Root>
)

const ComposerByoApiDialogBody = ({
  onOpenChange,
  onConfigured
}: Pick<ComposerByoApiDialogProps, 'onOpenChange' | 'onConfigured'>): React.JSX.Element => {
  const { t } = useTranslation()
  const { t: tSettings } = useTranslation()
  const encryptionAvailable = useSettingsStore((state) => state.encryptionAvailable)
  const agentFrameworkId = useSettingsStore((state) => state.agentFrameworkId)
  const frameworkEndpoints = useSettingsStore(selectFrameworkApiEndpoints)
  const frameworkDisplayName = useSettingsStore(selectFrameworkDisplayName)
  const saveValidatedProvider = useSettingsStore((state) => state.saveValidatedProvider)
  const setActiveProvider = useSettingsStore((state) => state.setActiveProvider)
  const openSettings = useSettingsStore((state) => state.openSettings)
  const [value, setValue] = useState<ProviderFormValue>(() =>
    createEmptyProviderFormValue({
      apiEndpoint: defaultCustomApiEndpoint(frameworkEndpoints)
    })
  )
  const [showErrors, setShowErrors] = useState(false)
  const [showKey, setShowKey] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [validationMessage, setValidationMessage] = useState<string | undefined>(undefined)
  const [validationOk, setValidationOk] = useState(false)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const errors: ProviderFormErrors = getProviderFormErrors(value)
  const keyOptional =
    value.baseUrl.trim() !== '' && !customProviderRequiresKey(value.baseUrl.trim())
  const frameworkCanDriveDraft = isProviderUsableByFramework(
    { apiEndpoints: providerFormApiEndpoints(value), type: value.type },
    { id: agentFrameworkId, supportedApiTypes: frameworkEndpoints }
  )

  const update = (patch: Partial<ProviderFormValue>): void => {
    setValidationMessage(undefined)
    setValidationOk(false)
    setValue((current) => ({ ...current, ...patch }))
  }

  const handleSubmit = async (): Promise<void> => {
    if (isSaving) return
    setShowErrors(true)
    setValidationMessage(undefined)
    setValidationOk(false)

    const fieldErrors = getProviderFormErrors(value)
    if (hasProviderFormErrors(fieldErrors) || !frameworkCanDriveDraft) return

    setIsSaving(true)
    try {
      const name =
        value.name.trim() || providerNameFromBaseUrl(value.baseUrl.trim(), t('Custom API'))
      const result = await saveValidatedProvider(toUpsertRequest(value, name))
      if (!mounted.current) return
      if (result.validation.applied === false) {
        setValidationMessage(t('The provider changed during testing. Try again.'))
        return
      }
      setValidationOk(result.validation.ok)
      setValidationMessage(describeValidation(result.validation, tSettings))
      if (!result.providerId || !result.validation.ok || result.validation.frameworkIncompatible)
        return

      await setActiveProvider(result.providerId, value.model.trim())
      if (!mounted.current) return
      onConfigured(result.providerId, value.model.trim())
      onOpenChange(false)
    } catch (error) {
      if (!mounted.current) return
      setValidationOk(false)
      setValidationMessage(
        error instanceof Error
          ? localizeProviderResourceMessage(error.message, tSettings)
          : t('Could not save provider.')
      )
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Dialog.Content
      className={dialogPanelClassName('w-[min(94vw,460px)] p-0')}
      aria-describedby="composer-byo-api-description"
    >
      <div className={dialogHeaderClassName}>
        <div className="flex min-w-0 items-center gap-2">
          <ProviderKindIcon kindKey="custom" className="size-4 shrink-0" />
          <Dialog.Title className={dialogTitleClassName}>
            {t('Configure your own API')}
          </Dialog.Title>
        </div>
        <Dialog.Close asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t('Close')}
            className={dialogCloseButtonClassName}
            disabled={isSaving}
          >
            <X className="size-4" aria-hidden="true" />
          </Button>
        </Dialog.Close>
      </div>

      <div className={dialogBodyClassName}>
        <p id="composer-byo-api-description" className={dialogDescriptionClassName}>
          {t('Connect any compatible API or local model. No Soma account needed.')}
        </p>
        {!encryptionAvailable ? (
          <ErrorNotice
            inline
            className="mt-4"
            tone="amber"
            description={t(
              'Secure key storage is unavailable. API keys cannot be saved until the system keychain is unlocked or authorized.'
            )}
          />
        ) : null}

        <div className="mt-5 space-y-4">
          <div className="space-y-1.5">
            <label
              className="text-xs font-medium text-muted-foreground"
              htmlFor="composer-byo-base-url"
            >
              {t('Base URL')}
            </label>
            <Input
              id="composer-byo-base-url"
              aria-label={t('Base URL')}
              aria-invalid={Boolean(showErrors && errors.baseUrl) || undefined}
              aria-describedby={
                showErrors && errors.baseUrl ? 'composer-byo-base-url-error' : undefined
              }
              autoFocus
              value={value.baseUrl}
              disabled={isSaving}
              placeholder="https://api.example.com"
              onChange={(event) => update({ baseUrl: event.target.value })}
            />
            {showErrors && errors.baseUrl ? (
              <p id="composer-byo-base-url-error" className="text-xs text-destructive" role="alert">
                {t(errors.baseUrl)}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <span className="text-xs font-medium text-muted-foreground">{t('API format')}</span>
            <Select
              value={value.apiEndpoint}
              disabled={isSaving}
              onValueChange={(apiEndpoint) =>
                update({ apiEndpoint: apiEndpoint as ProviderFormValue['apiEndpoint'] })
              }
            >
              <SelectTrigger aria-label={t('API format')} disabled={isSaving}>
                <span>{API_FORMAT_LABELS[value.apiEndpoint]}</span>
              </SelectTrigger>
              <SelectContent>
                {(['openai', 'anthropic', 'responses'] as const).map((apiEndpoint) => (
                  <SelectItem key={apiEndpoint} value={apiEndpoint}>
                    {API_FORMAT_LABELS[apiEndpoint]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {!frameworkCanDriveDraft ? (
              <p
                role="status"
                className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs leading-5 text-foreground"
              >
                {t('This API format does not work with {{framework}}. Choose a supported format.', {
                  framework: frameworkDisplayName
                })}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <label
              className="flex items-center gap-1 text-xs font-medium text-muted-foreground"
              htmlFor="composer-byo-api-key"
            >
              {t('API key')}
              {keyOptional ? (
                <span className="font-normal text-muted-foreground">{t('(optional)')}</span>
              ) : null}
            </label>
            <div className="relative">
              <Input
                id="composer-byo-api-key"
                aria-label={t('API key')}
                aria-invalid={Boolean(showErrors && errors.key) || undefined}
                aria-describedby={
                  showErrors && errors.key ? 'composer-byo-api-key-error' : undefined
                }
                type={showKey ? 'text' : 'password'}
                value={value.key}
                disabled={isSaving}
                placeholder={keyOptional ? t('Leave blank for a local server') : t('Paste API key')}
                className="pe-9"
                onChange={(event) => update({ key: event.target.value })}
              />
              <button
                type="button"
                aria-label={showKey ? t('Hide API key') : t('Show API key')}
                aria-pressed={showKey}
                disabled={isSaving}
                onClick={() => setShowKey((visible) => !visible)}
                className="absolute inset-y-0 end-0 flex w-9 items-center justify-center rounded-e-lg text-muted-foreground outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none"
              >
                {showKey ? (
                  <EyeOff className="size-4" aria-hidden="true" />
                ) : (
                  <Eye className="size-4" aria-hidden="true" />
                )}
              </button>
            </div>
            {showErrors && errors.key ? (
              <p id="composer-byo-api-key-error" className="text-xs text-destructive" role="alert">
                {t(errors.key)}
              </p>
            ) : null}
            <p className="text-xs text-muted-foreground">
              {t('Your API key is stored locally and sent only to the endpoint you configure.')}
            </p>
          </div>

          <div className="space-y-1.5">
            <label
              className="text-xs font-medium text-muted-foreground"
              htmlFor="composer-byo-model"
            >
              {t('Model')}
            </label>
            <Input
              id="composer-byo-model"
              aria-label={t('Model')}
              aria-invalid={Boolean(showErrors && errors.model) || undefined}
              aria-describedby={showErrors && errors.model ? 'composer-byo-model-error' : undefined}
              value={value.model}
              disabled={isSaving}
              placeholder={t('e.g. deepseek-chat')}
              onChange={(event) => update({ model: event.target.value })}
            />
            {showErrors && errors.model ? (
              <p id="composer-byo-model-error" className="text-xs text-destructive" role="alert">
                {t(errors.model)}
              </p>
            ) : null}
          </div>
        </div>

        {validationMessage ? (
          <p
            className={`mt-4 text-sm leading-5 ${validationOk ? 'text-primary' : 'text-destructive'}`}
            role="alert"
          >
            {validationMessage}
          </p>
        ) : null}
      </div>

      <div className={dialogFooterClassName}>
        <Button
          type="button"
          variant="ghost"
          className={dialogCloseButtonClassName}
          disabled={isSaving}
          onClick={() => {
            onOpenChange(false)
            openSettings()
          }}
        >
          {t('Open Settings')}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="border-0 shadow-none"
          disabled={isSaving}
          onClick={() => onOpenChange(false)}
        >
          {t('Cancel')}
        </Button>
        <Button
          type="button"
          onClick={() => void handleSubmit()}
          disabled={isSaving}
          aria-busy={Boolean(isSaving)}
        >
          {isSaving ? (
            <>
              <LoaderCircle
                className="size-4 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
              {t('Testing connection…')}
            </>
          ) : (
            t('Test & use')
          )}
        </Button>
      </div>
    </Dialog.Content>
  )
}

export { ComposerByoApiDialog }
