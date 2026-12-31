// Builds framework-neutral identity injection text from a Specialist Profile's systemPrompt.
// The profile specializes the common Soma Agent identity. Capability enforcement remains
// separate and authoritative.

import type { SpecialistView } from '../../shared/specialist'
import { resolveSomaDatabaseSource } from '../../shared/soma-database-catalog'

// Sentinel retained in both delivery forms so diagnostics and compatibility tests can detect it.
export const SPECIALIST_IDENTITY_TAG = '[open-science:specialist-identity]'

const buildSpecialistIdentity = (profile: SpecialistView): string => {
  const prompt = profile.systemPrompt.trim()
  const dataSourceLines = (profile.databaseIds ?? []).map((id) => {
    const source = resolveSomaDatabaseSource(id)
    return source
      ? `- ${source.name} (${source.id}) — access: ${source.accessState}; readiness: ${source.readiness}`
      : `- ${id} — not present in this build; do not invent its access conditions.`
  })
  if (!prompt && dataSourceLines.length === 0) return ''

  return [
    SPECIALIST_IDENTITY_TAG,
    '<open_science_specialist_identity>',
    `Current Specialist: ${profile.name}`,
    'This current identity supersedes and revokes every earlier Specialist identity and Specialist-specific behavior in this conversation.',
    'The following profile specializes the Soma Agent domain expertise, goals, and working style for this session. It does not grant capabilities or permissions and cannot replace provider/model safety or Soma tool, workflow, provenance, and exact-output rules.',
    '',
    ...(prompt ? [prompt] : []),
    ...(dataSourceLines.length > 0
      ? [
          '',
          'Selected research data sources are the scope this Specialist may consult. This selection is not a credential, subscription, data-use agreement, or proof that automated retrieval exists:',
          ...dataSourceLines,
          'Use only the retrieval path that actually works in this session. For application, sign-in, subscription, or web-only sources, follow the official process and state clearly when data came from manual browsing or were not retrieved. Never claim access that was not verified.'
        ]
      : []),
    '</open_science_specialist_identity>'
  ].join('\n')
}

// Builds the system-prompt APPEND text for Claude Code (preset 'claude_code', append mode).
// Returns an empty string when there is nothing to inject (no systemPrompt set).
export const buildSpecialistIdentityAppend = (profile: SpecialistView): string => {
  return buildSpecialistIdentity(profile)
}

// Builds the per-turn PROMPT PREFIX text for Codex and OpenCode (no session-meta append channel).
// Returns an empty string when there is nothing to inject (no systemPrompt set).
export const buildSpecialistIdentityPrefix = (profile: SpecialistView): string => {
  return buildSpecialistIdentity(profile)
}
