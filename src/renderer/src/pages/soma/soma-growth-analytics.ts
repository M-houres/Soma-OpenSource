import type {
  SomaCommerceGrowthEventInput,
  SomaCommerceGrowthEventName
} from '../../../../shared/soma-commerce'

export const trackSomaGrowthEvent = (
  eventName: SomaCommerceGrowthEventName,
  channel: string,
  metadata: SomaCommerceGrowthEventInput['metadata'] = {}
): void => {
  const api = window.api?.somaCommerce
  if (typeof api?.recordGrowthEvent !== 'function') return
  void api.recordGrowthEvent({ eventName, channel, metadata }).catch(() => undefined)
}
