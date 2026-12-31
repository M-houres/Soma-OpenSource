import { describe, expect, it, vi } from 'vitest'

import {
  createSomaCaseDeepLinkDelivery,
  type SomaCaseDeepLinkDeliveryItem
} from './case-deep-link-delivery'

const caseIds = (items: readonly SomaCaseDeepLinkDeliveryItem[]): string[] =>
  items.map((item) => item.caseId)

describe('Soma case deep link delivery', () => {
  it('extracts only valid soma case arguments and ignores unrelated argv entries', () => {
    const delivery = createSomaCaseDeepLinkDelivery()

    const result = delivery.enqueueFromArgv([
      'C:\\Program Files\\Soma\\Soma.exe',
      '.',
      '--enable-logging',
      'soma://case/geo-alpha?version=1.2.0',
      ' SOMA://CASE/geo-beta?version=1.0.0 ',
      'soma://library/geo-gamma?version=1.0.0',
      'https://example.com/case/geo-gamma?version=1.0.0',
      'soma://case/geo-delta?version=latest',
      'soma://case/geo-epsilon?version=1.0.0&token=secret',
      'prefix soma://case/geo-zeta?version=1.0.0'
    ])

    expect(caseIds(result.accepted)).toEqual(['geo-alpha', 'geo-beta'])
    expect(caseIds(result.delivered)).toEqual([])
    expect(result.duplicates).toBe(0)
    expect(result.rejected).toBe(2)
    expect(delivery.pending()).toEqual([
      {
        caseId: 'geo-alpha',
        version: '1.2.0',
        url: 'soma://case/geo-alpha?version=1.2.0'
      },
      {
        caseId: 'geo-beta',
        version: '1.0.0',
        url: 'soma://case/geo-beta?version=1.0.0'
      }
    ])
  })

  it('deduplicates equivalent URLs before and after the renderer becomes ready', () => {
    const delivery = createSomaCaseDeepLinkDelivery()
    const listener = vi.fn()
    delivery.subscribe(listener)

    const first = delivery.enqueueFromArgv([
      'soma://case/geo-alpha?version=1.2.0',
      ' SOMA://CASE/%67eo-alpha?version=1%2E2%2E0 ',
      'soma://case/geo-alpha?version=1.2.0'
    ])
    expect(caseIds(first.accepted)).toEqual(['geo-alpha'])
    expect(first.duplicates).toBe(2)
    expect(delivery.pending()).toHaveLength(1)

    delivery.markReady()
    const repeated = delivery.enqueueFromArgv(['soma://case/geo-alpha?version=1.2.0'])

    expect(repeated.accepted).toEqual([])
    expect(repeated.delivered).toEqual([])
    expect(repeated.duplicates).toBe(1)
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('keeps FIFO order while waiting and flushes it when the renderer becomes ready', () => {
    const delivery = createSomaCaseDeepLinkDelivery()
    const listener = vi.fn()
    delivery.subscribe(listener)

    const result = delivery.enqueueFromArgv([
      'soma://case/geo-first?version=1.0.0',
      'soma://case/geo-second?version=2.0.0',
      'soma://case/geo-third?version=3.0.0',
      'soma://case/geo-first?version=1.0.0'
    ])

    expect(caseIds(result.accepted)).toEqual(['geo-first', 'geo-second', 'geo-third'])
    expect(result.duplicates).toBe(1)
    expect(delivery.flush()).toEqual([])
    expect(caseIds(delivery.pending())).toEqual(['geo-first', 'geo-second', 'geo-third'])

    const delivered = delivery.markReady()

    expect(caseIds(delivered)).toEqual(['geo-first', 'geo-second', 'geo-third'])
    expect(listener.mock.calls.map(([item]) => item.caseId)).toEqual([
      'geo-first',
      'geo-second',
      'geo-third'
    ])
    expect(delivery.pending()).toEqual([])
    expect(delivery.isReady()).toBe(true)
    expect(delivery.markReady()).toEqual([])
  })

  it('delivers new links immediately when the renderer was already ready', () => {
    const delivery = createSomaCaseDeepLinkDelivery()
    const listener = vi.fn()
    delivery.subscribe(listener)
    delivery.markReady()

    const result = delivery.enqueueFromArgv([
      'soma://case/geo-ready-one?version=1.0.0',
      'soma://case/geo-ready-two?version=1.0.0'
    ])

    expect(caseIds(result.accepted)).toEqual(['geo-ready-one', 'geo-ready-two'])
    expect(caseIds(result.delivered)).toEqual(['geo-ready-one', 'geo-ready-two'])
    expect(listener.mock.calls.map(([item]) => item.caseId)).toEqual([
      'geo-ready-one',
      'geo-ready-two'
    ])
    expect(delivery.pending()).toEqual([])
  })

  it('re-arms after a renderer reload instead of sending to the replaced document', () => {
    const delivery = createSomaCaseDeepLinkDelivery()
    const listener = vi.fn()
    delivery.subscribe(listener)
    delivery.markReady()

    delivery.markUnready()
    const queued = delivery.enqueueFromArgv(['soma://case/geo-reloaded?version=1.0.0'])

    expect(queued.delivered).toEqual([])
    expect(caseIds(delivery.pending())).toEqual(['geo-reloaded'])
    expect(listener).not.toHaveBeenCalled()

    const delivered = delivery.markReady()

    expect(caseIds(delivered)).toEqual(['geo-reloaded'])
    expect(listener).toHaveBeenCalledTimes(1)
    expect(delivery.pending()).toEqual([])
  })

  it('never delivers malicious, ambiguous or unsupported URLs', () => {
    const delivery = createSomaCaseDeepLinkDelivery()
    const listener = vi.fn()
    delivery.subscribe(listener)
    delivery.markReady()

    const rejectedArguments = [
      'soma://case/geo-alpha/extra?version=1.0.0',
      'soma://case/%E0%A4%A?version=1.0.0',
      'soma://case/geo-alpha?version=1.0.0&token=secret',
      'soma://case/geo-alpha?version=1.0.0#payment',
      'soma://case/geo-alpha?version=1.0.0%0Ahttps%3A%2F%2Fevil.example',
      'soma://case/%2E%2E/admin?version=1.0.0',
      'soma://case/geo-alpha?version=1.0.0%26token%3Dsecret'
    ]
    const result = delivery.enqueueFromArgv([
      ...rejectedArguments,
      'soma://user:secret@case/geo-alpha?version=1.0.0'
    ])

    expect(result.accepted).toEqual([])
    expect(result.delivered).toEqual([])
    expect(result.rejected).toBe(rejectedArguments.length)
    expect(result.duplicates).toBe(0)
    expect(listener).not.toHaveBeenCalled()
    expect(delivery.pending()).toEqual([])
  })

  it('stops delivery to an unsubscribed adapter', () => {
    const delivery = createSomaCaseDeepLinkDelivery()
    const listener = vi.fn()
    const unsubscribe = delivery.subscribe(listener)
    unsubscribe()
    delivery.markReady()

    const result = delivery.enqueueFromArgv(['soma://case/geo-alpha?version=1.0.0'])

    expect(caseIds(result.delivered)).toEqual(['geo-alpha'])
    expect(listener).not.toHaveBeenCalled()
  })
})
