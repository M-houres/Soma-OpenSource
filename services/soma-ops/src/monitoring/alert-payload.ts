export type OpsAlertProvider = 'generic' | 'wecom' | 'feishu' | 'dingtalk' | 'slack'

export interface AlertMessage {
  eventId: string
  sentAt: string
  incidentId: string
  event: 'firing' | 'recovered'
  severity: 'info' | 'warning' | 'critical'
  title: string
  message: string
  details?: Record<string, unknown>
}

export interface AlertPayload {
  contentType: string
  body: string
}

const MAX_PROVIDER_TEXT_BYTES = 3_800

export function detectAlertProvider(hostname: string): OpsAlertProvider {
  const host = hostname.toLowerCase()
  if (host === 'qyapi.weixin.qq.com') return 'wecom'
  if (host === 'open.feishu.cn' || host === 'open.larksuite.com') return 'feishu'
  if (host === 'oapi.dingtalk.com') return 'dingtalk'
  if (host === 'hooks.slack.com') return 'slack'
  return 'generic'
}

function alertText(alert: AlertMessage): string {
  const detailLines = Object.entries(alert.details ?? {}).map(
    ([key, value]) => `${key}: ${String(value)}`
  )
  return [
    `[Soma Ops][${alert.severity}] ${alert.title}`,
    `state: ${alert.event}`,
    `incident: ${alert.incidentId}`,
    alert.message,
    ...detailLines,
    `eventId: ${alert.eventId}`,
    `sentAt: ${alert.sentAt}`
  ].join('\n')
}

function truncateUtf8(text: string, maxBytes: number): string {
  const buffer = Buffer.from(text, 'utf8')
  if (buffer.length <= maxBytes) return text
  return buffer
    .subarray(0, maxBytes)
    .toString('utf8')
    .replace(/\uFFFD$/u, '')
}

export function buildAlertPayload(provider: OpsAlertProvider, alert: AlertMessage): AlertPayload {
  const text = truncateUtf8(alertText(alert), MAX_PROVIDER_TEXT_BYTES)
  switch (provider) {
    case 'wecom':
      return {
        contentType: 'application/json',
        body: JSON.stringify({ msgtype: 'text', text: { content: text } })
      }
    case 'feishu':
      return {
        contentType: 'application/json',
        body: JSON.stringify({ msg_type: 'text', content: { text } })
      }
    case 'dingtalk':
      return {
        contentType: 'application/json',
        body: JSON.stringify({
          msgtype: 'markdown',
          markdown: { title: alert.title, text: text.replace(/\n/gu, '\n\n') }
        })
      }
    case 'slack':
      return { contentType: 'application/json', body: JSON.stringify({ text }) }
    case 'generic':
      return {
        contentType: 'application/json',
        body: JSON.stringify({ source: 'soma-ops', ...alert })
      }
  }
}

export interface AlertResponseAssessment {
  accepted: boolean
  providerCode?: number
  providerMessage?: string
}

function numericCode(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

export async function assessAlertResponse(
  provider: OpsAlertProvider,
  response: Response
): Promise<AlertResponseAssessment> {
  if (!response.ok) return { accepted: false }
  if (provider === 'generic' || provider === 'slack') return { accepted: true }

  let body: unknown
  try {
    const raw = await response.text()
    body = raw ? JSON.parse(raw) : null
  } catch {
    return { accepted: false, providerMessage: 'invalid JSON response' }
  }
  if (!body || typeof body !== 'object') {
    return { accepted: false, providerMessage: 'empty provider response' }
  }
  const record = body as Record<string, unknown>
  const code =
    numericCode(record.errcode) ?? numericCode(record.code) ?? numericCode(record.StatusCode)
  if (code === undefined) {
    return { accepted: false, providerMessage: 'provider response has no status code' }
  }
  const message =
    typeof record.errmsg === 'string'
      ? record.errmsg
      : typeof record.msg === 'string'
        ? record.msg
        : typeof record.StatusMessage === 'string'
          ? record.StatusMessage
          : undefined
  return { accepted: code === 0, providerCode: code, providerMessage: message }
}
