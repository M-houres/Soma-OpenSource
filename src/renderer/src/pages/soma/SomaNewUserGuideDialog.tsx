import { BookOpenText, Database, MessageSquareText, PlayCircle, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import * as Dialog from '@/components/ui/dialog'
import {
  dialogDescriptionClassName,
  dialogHeaderClassName,
  dialogOverlayClassName,
  dialogPanelClassName,
  dialogTitleClassName
} from '@/components/ui/dialog-chrome'
import { safeExternalHttpUrl } from '@/lib/safe-external-url'

export const SomaNewUserGuideDialog = ({
  open,
  onOpenChange,
  docsUrl
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  docsUrl?: string | null
}): React.JSX.Element => {
  const { t } = useTranslation()
  const safeDocsUrl = safeExternalHttpUrl(docsUrl)
  const guideSteps = [
    {
      icon: MessageSquareText,
      title: t('1. Describe the research goal'),
      body: t(
        'Start with the question, dataset, or deliverable you need. Soma turns it into a plan you can review before work begins.'
      )
    },
    {
      icon: BookOpenText,
      title: t('2. Add skills and references'),
      body: t(
        'Use the composer to attach research skills, research data, files, and literature. Keep only the context this task needs.'
      )
    },
    {
      icon: PlayCircle,
      title: t('3. Review the run and outputs'),
      body: t(
        'Follow tool activity as the task runs, approve sensitive actions when asked, and open the generated artifacts in the workspace.'
      )
    },
    {
      icon: Database,
      title: t('4. Keep your data local'),
      body: t(
        'Research projects, sessions, settings, and installed skills stay on this device. Your Soma account only covers sign-in, points, orders, and entitlements.'
      )
    }
  ] as const

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className={dialogOverlayClassName} />
        <Dialog.Content
          className={dialogPanelClassName('w-[min(92vw,700px)] overflow-hidden p-0')}
          aria-describedby={undefined}
        >
          <div className={dialogHeaderClassName}>
            <div className="flex items-center gap-2">
              <BookOpenText className="size-4 text-primary" aria-hidden="true" />
              <Dialog.Title className={dialogTitleClassName}>{t('New user guide')}</Dialog.Title>
            </div>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon-sm" aria-label={t('Close')}>
                <X className="size-4" aria-hidden="true" />
              </Button>
            </Dialog.Close>
          </div>

          <div className="max-h-[min(72vh,620px)] overflow-y-auto p-5 [scrollbar-width:thin]">
            <p className={dialogDescriptionClassName}>
              {t('A short path from a research question to a reviewable result.')}
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {guideSteps.map((step) => {
                const Icon = step.icon
                return (
                  <section
                    key={step.title}
                    className="rounded-xl border border-border-300 bg-bg-100/35 p-4"
                  >
                    <span className="grid size-8 place-items-center rounded-lg bg-primary/10 text-primary">
                      <Icon className="size-4" aria-hidden="true" />
                    </span>
                    <h3 className="mt-3 text-[13px] font-semibold text-text-000">{step.title}</h3>
                    <p className="mt-1.5 text-xs leading-5 text-text-300">{step.body}</p>
                  </section>
                )
              })}
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-300 bg-bg-100/35 px-4 py-3">
              <p className="text-xs leading-5 text-text-300">
                {t('You can reopen this guide from the account menu at any time.')}
              </p>
              {safeDocsUrl ? (
                <a
                  href={safeDocsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-medium text-primary hover:underline"
                >
                  {t('Open documentation')}
                </a>
              ) : null}
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
