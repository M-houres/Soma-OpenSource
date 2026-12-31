import { NO_ACTIVE_PROVIDER_MESSAGE } from '../../../../shared/run-error-classification'

export type AgentSetupRecovery = {
  panel: 'model' | 'agent'
  titleKey: string
  descriptionKey: string
  actionLabelKey: string
}

const PROVIDER_SETUP = NO_ACTIVE_PROVIDER_MESSAGE
const AGENT_RUNTIME_SETUP_PATTERN =
  /(?:claude executable(?: path)? is not configured|complete claude detection|opencode executable not found|codebuddy executable not found|codex acp adapter not found|install codex in settings|acp (?:connection|session) (?:failed|closed)|agent runtime (?:is )?(?:not ready|unavailable))/i

export const isAgentSetupRequired = (error: string | null | undefined): boolean => {
  const message = error?.trim()
  if (!message) return false
  return message.includes(PROVIDER_SETUP) || AGENT_RUNTIME_SETUP_PATTERN.test(message)
}

export const resolveAgentSetupRecovery = (
  error: string | null | undefined
): AgentSetupRecovery | undefined => {
  const message = error?.trim()
  if (!message) return undefined
  if (message.includes(PROVIDER_SETUP)) {
    return {
      panel: 'model',
      titleKey: 'Connect a model to Soma',
      descriptionKey:
        'Soma needs a model before it can start a research task. Choose a model in Settings, then send your question again. Your draft is preserved.',
      actionLabelKey: 'Model settings'
    }
  }
  if (AGENT_RUNTIME_SETUP_PATTERN.test(message)) {
    return {
      panel: 'agent',
      titleKey: 'Finish setting up Soma',
      descriptionKey:
        "Soma's task engine is not ready yet. Finish the setup in Settings, then send your question again. Your draft is preserved.",
      actionLabelKey: 'Finish setup'
    }
  }
  return undefined
}
