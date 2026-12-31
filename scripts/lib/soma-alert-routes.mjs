/* eslint-disable @typescript-eslint/explicit-function-return-type */

// Fail-closed validation and live delivery check for Soma alert routes.
//
// GA requires two independent alert paths. "Independent" means a different registrable domain:
// two webhooks on the same vendor domain can fail together during that vendor's outage.

import { createHash } from 'node:crypto'

const PRIVATE_HOST_PATTERN =
  /^(?:localhost|127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|0\.0\.0\.0|\[::1\])/i

const MULTI_LABEL_SUFFIXES = new Set([
  'co.uk',
  'org.uk',
  'com.cn',
  'net.cn',
  'org.cn',
  'com.au',
  'co.jp',
  'co.kr'
])

export const registrableDomain = (hostname) => {
  const labels = String(hostname).toLowerCase().split('.').filter(Boolean)
  if (labels.length <= 2) return labels.join('.')
  const lastTwo = labels.slice(-2).join('.')
  if (MULTI_LABEL_SUFFIXES.has(lastTwo)) return labels.slice(-3).join('.')
  return lastTwo
}

export const detectAlertProvider = (hostname) => {
  const host = String(hostname).toLowerCase()
  if (host === 'qyapi.weixin.qq.com') return 'wecom'
  if (host === 'open.feishu.cn' || host === 'open.larksuite.com') return 'feishu'
  if (host === 'oapi.dingtalk.com') return 'dingtalk'
  if (host === 'hooks.slack.com') return 'slack'
  return 'generic'
}

const alertText = (alert) =>
  [
    '[Soma Ops][' + alert.severity + '] ' + alert.title,
    'state: ' + alert.event,
    'incident: ' + alert.incidentId,
    alert.message,
    'eventId: ' + alert.eventId,
    'sentAt: ' + alert.sentAt
  ].join('\n')

export const buildAlertPayload = (provider, alert) => {
  const text = alertText(alert)
  if (provider === 'wecom') return JSON.stringify({ msgtype: 'text', text: { content: text } })
  if (provider === 'feishu') return JSON.stringify({ msg_type: 'text', content: { text } })
  if (provider === 'dingtalk')
    return JSON.stringify({
      msgtype: 'markdown',
      markdown: { title: alert.title, text: text.replace(/\n/g, '\n\n') }
    })
  if (provider === 'slack') return JSON.stringify({ text })
  return JSON.stringify({ source: 'soma-ops', ...alert })
}

export const assessAlertResponse = async (provider, response) => {
  if (!response.ok) return { accepted: false }
  if (provider === 'generic' || provider === 'slack') return { accepted: true }
  let body
  try {
    const raw = await response.text()
    body = raw ? JSON.parse(raw) : null
  } catch {
    return { accepted: false, providerMessage: 'invalid JSON response' }
  }
  if (!body || typeof body !== 'object')
    return { accepted: false, providerMessage: 'empty provider response' }
  const code = [body.errcode, body.code, body.StatusCode].find(
    (value) => typeof value === 'number' && Number.isFinite(value)
  )
  if (code === undefined)
    return { accepted: false, providerMessage: 'provider response has no status code' }
  const providerMessage = [body.errmsg, body.msg, body.StatusMessage].find(
    (value) => typeof value === 'string'
  )
  return { accepted: code === 0, providerCode: code, providerMessage }
}

export const parseAlertRoutes = (input) => {
  const rawRoutes = Array.isArray(input?.routes) ? input.routes : []
  if (rawRoutes.length < 2) throw new Error('At least two alert routes are required.')
  const routes = rawRoutes.map((route, index) => {
    const id = String(route?.id ?? '').trim()
    if (!id) throw new Error('Alert route ' + (index + 1) + ' has no id.')
    let url
    try {
      url = new URL(String(route?.url ?? ''))
    } catch {
      throw new Error('Alert route "' + id + '" has an invalid URL.')
    }
    if (url.protocol !== 'https:') throw new Error('Alert route "' + id + '" must use https://.')
    if (url.username || url.password)
      throw new Error('Alert route "' + id + '" must not embed credentials.')
    if (PRIVATE_HOST_PATTERN.test(url.hostname))
      throw new Error('Alert route "' + id + '" must not target a loopback or private host.')
    return {
      id,
      url: url.toString(),
      host: url.hostname,
      provider: detectAlertProvider(url.hostname)
    }
  })
  const ids = new Set(routes.map((route) => route.id))
  if (ids.size !== routes.length) throw new Error('Alert route ids must be unique.')
  const domains = new Set(routes.map((route) => registrableDomain(route.host)))
  if (domains.size < 2)
    throw new Error('Alert routes must use two independent registrable domains.')
  return routes
}

export const redactAlertRoute = (route) => ({
  id: route.id,
  host: route.host,
  provider: route.provider,
  urlSha256Prefix: createHash('sha256').update(route.url).digest('hex').slice(0, 12)
})
