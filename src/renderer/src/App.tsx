import { ApplicationPresentationHost } from '@/ApplicationPresentationHost'
import { SessionPackageImportError } from '@/components/SessionPackageImportError'
import { SessionPackageOperation } from '@/components/SessionPackageOperation'
import { SomaCaseDeepLinkBridge } from '@/pages/soma/SomaCaseDeepLinkBridge'

const App = (): React.JSX.Element => (
  <>
    <SomaCaseDeepLinkBridge />
    <ApplicationPresentationHost />
    <SessionPackageOperation />
    <SessionPackageImportError />
  </>
)

export default App
