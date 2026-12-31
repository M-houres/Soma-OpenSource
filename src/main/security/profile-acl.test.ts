import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { hardenProfileAcl, windowsProfileAclHardeningScript } from './profile-acl'

const roots: string[] = []

const tempRoot = (): string => {
  const root = mkdtempSync(join(tmpdir(), 'soma-acl-'))
  roots.push(root)
  return root
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('profile ACL hardening', () => {
  it('replaces every existing ACE with the user, SYSTEM and Administrators', () => {
    const script = windowsProfileAclHardeningScript("C:\\Users\\o'brien\\.soma")

    expect(script).toContain('SetAccessRuleProtection($true,$false)')
    expect(script).toContain('GetAccessRules($true,$false')
    expect(script).toContain('RemoveAccessRule($rule)')
    expect(script).toContain("'C:\\Users\\o''brien\\.soma'")
    expect(script).toContain("S-1-5-18")
    expect(script).toContain("S-1-5-32-544")
    expect(script).not.toContain('CodexSandboxUsers')
  })

  it('does nothing outside Windows', () => {
    expect(hardenProfileAcl(tempRoot(), { platform: 'linux' })).toBe(false)
  })

  it('skips an already hardened profile', () => {
    const root = tempRoot()
    writeFileSync(join(root, '.acl-hardened-v1'), '{"version":1}\n')

    expect(hardenProfileAcl(root, { platform: 'win32' })).toBe(false)
  })
})
