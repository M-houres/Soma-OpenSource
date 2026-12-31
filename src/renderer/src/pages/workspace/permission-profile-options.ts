import { Shield, ShieldAlert, ShieldCheck } from 'lucide-react'

import type { PermissionProfileId } from '../../../../shared/permission-profiles'

// `as const` keeps the catalog keys as literals so t() stays compile-time checked against the
// English catalog.
const permissionProfiles = [
  {
    id: 'ask',
    labelKey: 'Ask for approval',
    shortLabelKey: 'Ask',
    descriptionKey:
      'Ask before file edits, commands, network, and MCP tools. A Connector policy can still allow or block a specific tool first.',
    icon: Shield
  },
  {
    id: 'auto',
    labelKey: 'Auto-approve edits',
    shortLabelKey: 'Auto',
    descriptionKey:
      'Auto-approve workspace edits and supported Library workflows. Commands, network, MCP tools, and Connector policies still apply.',
    icon: ShieldCheck
  },
  {
    id: 'full',
    labelKey: 'Full access',
    shortLabelKey: 'Full access',
    descriptionKey:
      'Run commands, edits, and network requests without prompts. Connector Block rules, required credentials, and Specialist scope limits can still stop a request.',
    icon: ShieldAlert
  }
] as const satisfies ReadonlyArray<{
  id: PermissionProfileId
  labelKey: string
  shortLabelKey: string
  descriptionKey: string
  icon: typeof Shield
}>

// Borderless capsule colors per level: ask stays neutral, auto is blue, full warns in amber.
const profileCapsuleClassName: Record<PermissionProfileId, string> = {
  ask: 'bg-bg-200 text-text-000',
  auto: 'bg-blue-500/10 text-blue-600 dark:text-blue-400',
  full: 'bg-status-warning-surface/10 dark:bg-status-warning-dark-surface/10 text-status-warning-foreground dark:text-status-warning-dark-foreground'
}

export { permissionProfiles, profileCapsuleClassName }
