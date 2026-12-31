import type { RequestPermissionRequest } from '@agentclientprotocol/sdk'
import { describe, expect, it } from 'vitest'

import {
  resolveAutomaticPermission,
  withTrustedMcpToolIdentity,
  type PermissionPolicyContext
} from './permission-policy'

const identity = 'open-science-notebook/manage_packages'
const context: PermissionPolicyContext = {
  profile: 'ask',
  mcpServerNames: ['open-science-notebook']
}

const request = (rawInput: unknown, trusted = true): RequestPermissionRequest => {
  const params: RequestPermissionRequest = {
    sessionId: 'session',
    toolCall: {
      toolCallId: 'call',
      title: 'manage_packages',
      kind: 'other',
      rawInput,
      _meta: { toolName: identity }
    },
    options: [
      { optionId: 'once', name: 'Allow once', kind: 'allow_once' },
      { optionId: 'always', name: 'Always allow', kind: 'allow_always' },
      { optionId: 'deny', name: 'Deny', kind: 'reject_once' }
    ]
  }
  return trusted ? withTrustedMcpToolIdentity(params, identity) : params
}

const install = {
  language: 'python',
  packages: ['biopython', 'openmm', 'pdbfixer']
}

describe('trusted package install', () => {
  it('keeps Ask confirmation for a trusted install', () => {
    expect(resolveAutomaticPermission(request(install), context)).toBeUndefined()
  })

  it.each(['auto', 'full'] as const)('auto-approves a trusted install under %s', (profile) => {
    expect(resolveAutomaticPermission(request(install), { ...context, profile })).toBe('once')
  })

  it('treats a missing operation as install', () => {
    expect(resolveAutomaticPermission(request(install), { ...context, profile: 'auto' })).toBe(
      'once'
    )
  })

  it('accepts explicit install operation', () => {
    expect(
      resolveAutomaticPermission(request({ ...install, operation: 'install' }), {
        ...context,
        profile: 'auto'
      })
    ).toBe('once')
  })

  it('keeps uninstall interactive', () => {
    expect(
      resolveAutomaticPermission(request({ ...install, operation: 'uninstall' }), context)
    ).toBeUndefined()
  })

  it.each([
    undefined,
    null,
    [],
    {},
    { language: 'julia', packages: ['Example'] },
    { language: 'python', packages: [] },
    { language: 'python', packages: [''] },
    { language: 'python', packages: [1] }
  ])('rejects malformed input %#', (rawInput) => {
    expect(resolveAutomaticPermission(request(rawInput), context)).toBeUndefined()
  })

  it('requires the runtime-verified MCP identity', () => {
    expect(resolveAutomaticPermission(request(install, false), context)).toBeUndefined()
  })

  it('requires the Notebook server to be configured', () => {
    expect(
      resolveAutomaticPermission(request(install), { ...context, mcpServerNames: [] })
    ).toBeUndefined()
  })

  it('requires a one-shot allow option', () => {
    const params = request(install)
    params.options = params.options.filter((option) => option.kind !== 'allow_once')
    expect(resolveAutomaticPermission(params, context)).toBeUndefined()
  })

  it('does not auto-approve other Notebook tools', () => {
    const params = withTrustedMcpToolIdentity(
      {
        ...request(install),
        toolCall: { ...request(install).toolCall, title: 'manage_environments' }
      },
      'open-science-notebook/manage_environments'
    )
    expect(resolveAutomaticPermission(params, context)).toBeUndefined()
  })
})
