import type { DesktopNativeOperation } from '../desktop-native-contract'
import type {
  ResearchBrowserDownloadReceipt,
  ResearchBrowserPage
} from './research-browser'

type ResearchBrowserNativeRequest = Extract<
  DesktopNativeOperation,
  { operation: 'research-browser' }
>['request']

type RequestNative = (
  request: DesktopNativeOperation,
  signal?: AbortSignal
) => Promise<unknown>

type CaptureResult = Readonly<{
  data: string
  sizeBytes: number
}>

export const createRemoteResearchBrowserPage = (
  sessionKey: string,
  requestNative: RequestNative
): ResearchBrowserPage => {
  const invoke = (request: ResearchBrowserNativeRequest, signal?: AbortSignal): Promise<unknown> =>
    requestNative({ operation: 'research-browser', request }, signal)

  return {
    load: async (url, signal) => {
      await invoke({ action: 'load', sessionKey, url }, signal)
    },
    evaluate: async <T>(script: string, signal?: AbortSignal): Promise<T> =>
      (await invoke({ action: 'evaluate', sessionKey, script }, signal)) as T,
    capturePng: async () => {
      const result = (await invoke({ action: 'capture', sessionKey })) as CaptureResult
      return Buffer.from(result.data, 'base64')
    },
    download: async (ref, directory, signal): Promise<ResearchBrowserDownloadReceipt> =>
      (await invoke(
        { action: 'download', sessionKey, ref, directory },
        signal
      )) as ResearchBrowserDownloadReceipt,
    close: async () => {
      await invoke({ action: 'close', sessionKey })
    }
  }
}
