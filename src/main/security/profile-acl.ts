import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// The config root holds the local database, web token, provider credentials and session state. On
// Windows it inherits whatever the parent profile grants; this narrows it to the signed-in user,
// SYSTEM and Administrators. The marker keeps the one-time cost off every later launch while a
// deleted marker (or a new profile) re-applies the policy.
const ACL_MARKER = '.acl-hardened-v1'

const powershellLiteral = (value: string): string => value.replaceAll("'", "''")

export const windowsProfileAclHardeningScript = (path: string): string => {
  const literal = powershellLiteral(path)
  return (
    `$path='${literal}'; ` +
    '$current=[System.Security.Principal.WindowsIdentity]::GetCurrent().User; ' +
    "$system=[System.Security.Principal.SecurityIdentifier]::new('S-1-5-18'); " +
    "$administrators=[System.Security.Principal.SecurityIdentifier]::new('S-1-5-32-544'); " +
    '$inheritance=[System.Security.AccessControl.InheritanceFlags]::ContainerInherit -bor ' +
    '[System.Security.AccessControl.InheritanceFlags]::ObjectInherit; ' +
    '$propagation=[System.Security.AccessControl.PropagationFlags]::None; ' +
    '$allow=[System.Security.AccessControl.AccessControlType]::Allow; ' +
    '$acl=[System.IO.Directory]::GetAccessControl($path); ' +
    '$acl.SetAccessRuleProtection($true,$false); ' +
    '$existing=$acl.GetAccessRules($true,$false,[System.Security.Principal.SecurityIdentifier]); ' +
    'foreach($rule in $existing){[void]$acl.RemoveAccessRule($rule)}; ' +
    '@($current,$system,$administrators) | ForEach-Object { ' +
    '$rule=[System.Security.AccessControl.FileSystemAccessRule]::new(' +
    '$_,[System.Security.AccessControl.FileSystemRights]::FullControl,' +
    '$inheritance,$propagation,$allow); ' +
    '[void]$acl.AddAccessRule($rule) }; ' +
    '[System.IO.Directory]::SetAccessControl($path,$acl)'
  )
}

const resolvePowerShell = (): string => {
  const windowsRoot = process.env.SystemRoot || process.env.WINDIR
  return windowsRoot
    ? join(windowsRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    : 'powershell.exe'
}

export const hardenProfileAcl = (
  configRoot: string,
  options: {
    platform?: NodeJS.Platform
    log?: (message: string, error?: unknown) => void
  } = {}
): boolean => {
  if ((options.platform ?? process.platform) !== 'win32') return false
  const marker = join(configRoot, ACL_MARKER)
  if (existsSync(marker)) return false
  try {
    mkdirSync(configRoot, { recursive: true, mode: 0o700 })
    execFileSync(
      resolvePowerShell(),
      ['-NoProfile', '-NonInteractive', '-Command', windowsProfileAclHardeningScript(configRoot)],
      { encoding: 'utf8', windowsHide: true, stdio: 'ignore' }
    )
    writeFileSync(
      marker,
      `${JSON.stringify({ version: 1, hardenedAt: new Date().toISOString() })}\n`,
      { mode: 0o600 }
    )
    return true
  } catch (error) {
    options.log?.('Profile ACL hardening failed; the profile keeps its current permissions.', error)
    return false
  }
}
