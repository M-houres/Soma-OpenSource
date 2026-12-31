import type { SettingsPanelId } from '../../lib/settings-navigation'

type Translate = (key: string, options?: Record<string, unknown>) => string

export type SkillAdmissionRecovery = {
  panel: Extract<SettingsPanelId, 'skills' | 'specialists' | 'agent'>
  actionLabelKey: string
  skillId?: string
}

const UNKNOWN_SKILL =
  /^Unknown Skill IDs: (.+?)\. Remove them from this message, or install those Skills in Skills settings and try again\.$/
const EXPERT_SKILLS_NOT_INSTALLED =
  /^This Expert's selected Skills are not installed: (.+?)\. Open the Expert's settings to install or replace them, or remove them from this message\.$/
const UNAVAILABLE_SKILLS =
  /^Unavailable Skill IDs: (.+?)\. Enable or repair them in Skills settings, or remove them from this message\.$/
const SKILLS_NOT_ASSIGNED =
  /^Skill IDs not assigned to this Expert: (.+?)\. Add them in the Expert's Skills settings, or remove them from this message\.$/
const EXPERT_ALL_SKILLS_MISSING =
  /^This (?:Expert|Specialist) cannot run because none of its selected Skills are installed(?: or available)?: (.+?)\. Open the Expert's settings to install or replace them, or switch this Session to the Main Agent\.$/
const SKILL_NOT_ALLOWED =
  /^Skill "(.+?)" is not available to the (?:active specialist|active Expert)\.$/
const MAIN_SKILL_DISABLED = /^Skill "(.+?)" is not available to (?:the )?Main Agent\.$/u
const SESSION_SKILLS_DENIED = /^Skills are not available to this session\.$/
const BOUND_EXPERT_UNAVAILABLE = /^The bound [Ss]pecialist is unavailable/i
const REQUESTED_EXPERT_UNKNOWN = /^Requested [Ss]pecialist is unknown/i
const REQUESTED_EXPERT_AMBIGUOUS = /^Requested [Ss]pecialist is ambiguous/i
const REQUESTED_EXPERT_UNAVAILABLE = /^Requested [Ss]pecialist is unavailable/i
const EXPERT_BINDING_CONFLICT = /^Session .+ is bound to a different Specialist\.$/
const EXPERT_SCOPE_UNRESOLVED =
  /Skill scope could not be resolved|Specialist identity resolution is unavailable/i

const stripUnavailableReasons = (ids: string): string =>
  ids.replace(
    /\s*\((?:disabled for the Main Agent|installed but unavailable|Connector is not provisioned)\)/giu,
    ''
  )

const firstQuotedSkillId = (ids: string): string | undefined => /^"([^"]+)"/.exec(ids)?.[1]

// A Skill/Specialist admission failure is an expected, user-correctable state. The UI should point
// at the setting that owns the missing resource instead of treating it as an opaque app failure.
export const resolveSkillAdmissionRecovery = (
  error: string | null | undefined
): SkillAdmissionRecovery | undefined => {
  const message = error?.trim()
  if (!message) return undefined
  if (UNKNOWN_SKILL.test(message) || EXPERT_SKILLS_NOT_INSTALLED.test(message)) {
    return { panel: 'skills', actionLabelKey: 'Skill settings' }
  }
  const unavailable = UNAVAILABLE_SKILLS.exec(message)
  if (unavailable?.[1]) {
    const skillId = firstQuotedSkillId(unavailable[1])
    return {
      panel: 'skills',
      actionLabelKey: 'Skill settings',
      ...(skillId ? { skillId } : {})
    }
  }
  const mainDisabled = MAIN_SKILL_DISABLED.exec(message)
  if (mainDisabled?.[1]) {
    return { panel: 'skills', actionLabelKey: 'Skill settings', skillId: mainDisabled[1] }
  }
  if (
    SKILLS_NOT_ASSIGNED.test(message) ||
    EXPERT_ALL_SKILLS_MISSING.test(message) ||
    BOUND_EXPERT_UNAVAILABLE.test(message) ||
    REQUESTED_EXPERT_UNKNOWN.test(message) ||
    REQUESTED_EXPERT_AMBIGUOUS.test(message) ||
    REQUESTED_EXPERT_UNAVAILABLE.test(message) ||
    EXPERT_BINDING_CONFLICT.test(message) ||
    EXPERT_SCOPE_UNRESOLVED.test(message) ||
    SKILL_NOT_ALLOWED.test(message)
  ) {
    return { panel: 'specialists', actionLabelKey: 'Expert settings' }
  }
  if (SESSION_SKILLS_DENIED.test(message)) {
    return { panel: 'agent', actionLabelKey: 'Agent settings' }
  }
  return undefined
}

export const localizeSkillAdmissionError = (
  error: string | null | undefined,
  t: Translate
): string | undefined => {
  const message = error?.trim()
  if (!message) return undefined
  let match = UNKNOWN_SKILL.exec(message)
  if (match?.[1]) {
    return t(
      'Unknown Skill IDs: {{ids}}. Remove them from this message, or install those Skills in Skills settings and try again.',
      { ids: match[1] }
    )
  }
  match = EXPERT_SKILLS_NOT_INSTALLED.exec(message)
  if (match?.[1]) {
    return t(
      "This Expert's selected Skills are not installed: {{ids}}. Open the Expert's settings to install or replace them, or remove them from this message.",
      { ids: match[1] }
    )
  }
  match = UNAVAILABLE_SKILLS.exec(message)
  if (match?.[1]) {
    const disabledForMain = /^"([^"]+)" \(disabled for the Main Agent\)$/iu.exec(match[1])
    if (disabledForMain?.[1]) {
      return t('Skill "{{id}}" is not available to the Main Agent.', { id: disabledForMain[1] })
    }
    return t(
      'Unavailable Skill IDs: {{ids}}. Enable or repair them in Skills settings, or remove them from this message.',
      { ids: stripUnavailableReasons(match[1]) }
    )
  }
  match = SKILLS_NOT_ASSIGNED.exec(message)
  if (match?.[1]) {
    return t(
      "Skill IDs not assigned to this Expert: {{ids}}. Add them in the Expert's Skills settings, or remove them from this message.",
      { ids: match[1] }
    )
  }
  match = EXPERT_ALL_SKILLS_MISSING.exec(message)
  if (match?.[1]) {
    return t(
      "This Expert cannot run because none of its selected Skills are installed or available: {{ids}}. Open the Expert's settings to install or replace them, or switch this Session to the Main Agent.",
      { ids: match[1] }
    )
  }
  match = SKILL_NOT_ALLOWED.exec(message)
  if (match?.[1]) {
    return t('Skill "{{id}}" is not available to the active Expert.', { id: match[1] })
  }
  match = MAIN_SKILL_DISABLED.exec(message)
  if (match?.[1]) {
    return t('Skill "{{id}}" is not available to the Main Agent.', { id: match[1] })
  }
  if (SESSION_SKILLS_DENIED.test(message)) {
    return t('Skills are not available to this session.')
  }
  if (BOUND_EXPERT_UNAVAILABLE.test(message)) {
    return t(
      'The bound Expert is unavailable. Enable or repair it in Expert settings, or switch this Session to the Main Agent.'
    )
  }
  if (REQUESTED_EXPERT_AMBIGUOUS.test(message)) {
    return t(
      'The requested Expert name is ambiguous. Choose the Expert again, or switch this Session to the Main Agent.'
    )
  }
  if (REQUESTED_EXPERT_UNKNOWN.test(message)) {
    return t(
      'The requested Expert was not found. Check Expert settings, or switch this Session to the Main Agent.'
    )
  }
  if (REQUESTED_EXPERT_UNAVAILABLE.test(message)) {
    return t(
      'The requested Expert is unavailable. Enable or repair it in Expert settings, or switch this Session to the Main Agent.'
    )
  }
  if (EXPERT_BINDING_CONFLICT.test(message)) {
    return t(
      'This Session is bound to a different Expert. Reopen the Session or switch its Expert in Expert settings.'
    )
  }
  return undefined
}
