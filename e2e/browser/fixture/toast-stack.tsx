import '@/assets/main.css'
import { createRoot } from 'react-dom/client'

import { ActionToast, ActionToastStack } from '@/components/ActionToast'
import { RuntimeUpdateOutcomeNotice } from '@/components/runtime-update-outcome-notice'
import { initI18n, prepareI18nLocale } from '@/i18n'
import { useUpdateStore } from '@/stores/update-store'

await prepareI18nLocale('en')
initI18n('en')

useUpdateStore.setState({
  isDialogOpen: false,
  status: {
    state: 'ready',
    current: '4.5.4',
    latest: '4.5.5',
    outcome: 'installed'
  }
})

createRoot(document.getElementById('root')!).render(
  <ActionToastStack>
    <div className="contents">
      <ActionToast
        title="Another update notice"
        detail="Two independent notices must share one stack instead of covering each other."
        dismissLabel="Dismiss"
        onDismiss={() => undefined}
        testId="ordinary-toast"
      />
    </div>
    <RuntimeUpdateOutcomeNotice />
  </ActionToastStack>
)
