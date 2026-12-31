import { Cpu, Laptop, PackageCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import {
  SOMA_DETAIL_SECTION_CLASS,
  SOMA_DETAIL_SECTION_TITLE_CLASS
} from '@/pages/soma/soma-detail-layout'

// Facts shared by every Specialist detail surface. A Specialist is an installed local profile,
// not a cloud-hosted worker; model calls are the only step that may leave this device.
const SpecialistRuntimeFacts = (): React.JSX.Element => {
  const { t } = useTranslation()
  const facts = [
    {
      Icon: Laptop,
      title: t('Delivered by Soma Cloud, run locally'),
      body: t(
        'Soma Cloud delivers and verifies the package. Installation writes it into your local Specialist library, where it is bound to one conversation at a time—not a continuously running cloud service.'
      )
    },
    {
      Icon: Cpu,
      title: t('Model calls follow your provider'),
      body: t(
        'Whether inference leaves this device depends on the model provider and endpoint configured in Soma.'
      )
    },
    {
      Icon: PackageCheck,
      title: t('Checked before install'),
      body: t(
        'The package is validated before it is written locally. Scripts bundled in a package are not executed during installation.'
      )
    }
  ] as const

  return (
    <section className={SOMA_DETAIL_SECTION_CLASS} data-testid="specialist-runtime-facts">
      <h2 className={SOMA_DETAIL_SECTION_TITLE_CLASS}>{t('How this Specialist runs')}</h2>
      <div className="mt-5 grid gap-x-8 gap-y-5 sm:grid-cols-3">
        {facts.map(({ Icon, title, body }) => (
          <div key={title} className="flex gap-2.5">
            <Icon className="mt-0.5 size-3.5 shrink-0 text-text-000/35" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-[12.5px] font-medium leading-5 text-text-000/80">{title}</p>
              <p className="mt-1 text-[12px] leading-5 text-text-000/50">{body}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

export { SpecialistRuntimeFacts }
