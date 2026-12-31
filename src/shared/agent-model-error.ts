export type AgentModelProtocol = 'Chat Completions' | 'Responses' | 'Messages'

export type AgentModelTransportFailure =
  | Readonly<{
      protocol: AgentModelProtocol
      kind: 'http'
      status: number
    }>
  | Readonly<{
      protocol: AgentModelProtocol
      kind: 'network'
    }>
  | Readonly<{
      protocol: AgentModelProtocol
      kind: 'protocol'
    }>
  | Readonly<{
      protocol: AgentModelProtocol
      kind: 'limit'
    }>

const HTTP_FAILURE_PATTERN = /\b(Chat Completions|Responses|Messages)\s+HTTP\s+([45]\d{2})\b/i
const CODE_FAILURE_PATTERN =
  /\b(Chat Completions|Responses|Messages)\s+(network|protocol|limit)\s+error\b/i

const canonicalProtocol = (value: string): AgentModelProtocol => {
  const normalized = value.toLowerCase()
  if (normalized === 'responses') return 'Responses'
  if (normalized === 'messages') return 'Messages'
  return 'Chat Completions'
}

// Soma Agent's protocol adapters use these exact, bounded error messages after a provider request
// fails. Recognizing them lets the host classify the failure without guessing from arbitrary prose.
export const parseAgentModelTransportFailure = (
  error: string | null | undefined
): AgentModelTransportFailure | undefined => {
  const message = error?.trim()
  if (!message) return undefined

  const http = HTTP_FAILURE_PATTERN.exec(message)
  if (http?.[1] && http[2]) {
    return {
      protocol: canonicalProtocol(http[1]),
      kind: 'http',
      status: Number(http[2])
    }
  }

  const coded = CODE_FAILURE_PATTERN.exec(message)
  if (!coded?.[1] || !coded[2]) return undefined
  return {
    protocol: canonicalProtocol(coded[1]),
    kind: coded[2].toLowerCase() as 'network' | 'protocol' | 'limit'
  }
}
