// Stable codes for user-correctable Skill/Specialist admission failures. They cross the Task API and
// the ACP error boundary, so keep them in the shared contract instead of matching provider text.
export type SkillAdmissionErrorCode =
  'skill_not_found' | 'skill_not_available' | 'skill_not_allowed' | 'specialist_unavailable'

// App-authored admission messages are expected failures: the user fixes them in Skills/Expert
// settings, so they must not offer the "Report error" affordance as if they were app bugs.
const SKILL_ADMISSION_MESSAGE_PATTERNS: readonly RegExp[] = [
  /Unknown Skill IDs:/i,
  /Unavailable Skill IDs:/i,
  /Skill IDs not assigned to this (?:Expert|Specialist):/i,
  /This Expert's selected Skills are not installed:/i,
  /This Expert cannot run because none of its selected Skills are installed:/i,
  /This Specialist cannot run because none of its selected Skills are installed:/i,
  /The (?:bound|selected) (?:[Ss]pecialist|Expert) is unavailable\./i,
  /Requested (?:[Ss]pecialist|Expert) is (?:unknown|ambiguous|unavailable)/i,
  /This (?:Expert|Specialist) cannot run because none of its selected Skills are (?:installed or available|installed):/i,
  /Session .+ is bound to a different Specialist\./i,
  /Skills are not available to this session\./i,
  /Skill ".+" is not available to the active specialist\./i,
  /Skill ".+" is not available to Main Agent\./i
]

export const isSkillAdmissionFailure = (error: string | null | undefined): boolean => {
  const message = error?.trim()
  if (!message) return false
  return SKILL_ADMISSION_MESSAGE_PATTERNS.some((pattern) => pattern.test(message))
}

export { SKILL_ADMISSION_MESSAGE_PATTERNS }
