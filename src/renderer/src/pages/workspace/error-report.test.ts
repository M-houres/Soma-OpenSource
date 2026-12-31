import { describe, expect, it } from 'vitest'

import {
  CODEX_SHARED_PROVIDER_ID,
  CODEX_SUBSCRIPTION_PROVIDER_ID
} from '../../../../shared/settings'
import {
  buildEnvironmentBlock,
  buildErrorReportMailto,
  buildErrorReportText,
  classifySomaRunFailure,
  formatProviderModel,
  isInsufficientBalanceRunFailure,
  isWindowsProtectedRuntimeAclDenied,
  isWindowsProtectedRuntimeFailure,
  normalizeRunFailureError,
  osLabelForPlatform,
  resolveSessionSubject,
  sanitizeErrorForSupport,
  somaGatewayErrorKey,
  type ErrorReportContext
} from './error-report'

describe('Windows protected runtime failures', () => {
  it('recognizes an ACL denial behind the bounded probe marker', () => {
    const error =
      "Error invoking remote method 'acp:create-session': ApplicationCommandError: Windows runtime is incompatible with protected execution. (WINDOWS_ACL_ACCESS_DENIED)"

    expect(isWindowsProtectedRuntimeFailure(error)).toBe(true)
    expect(isWindowsProtectedRuntimeAclDenied(error)).toBe(true)
  })

  it('does not treat a generic runtime incompatibility as an ACL denial', () => {
    const error = 'Windows runtime is incompatible with protected execution.'

    expect(isWindowsProtectedRuntimeFailure(error)).toBe(true)
    expect(isWindowsProtectedRuntimeAclDenied(error)).toBe(false)
  })

  it('ignores unrelated failures', () => {
    expect(isWindowsProtectedRuntimeFailure('The run failed with no error message.')).toBe(false)
    expect(isWindowsProtectedRuntimeAclDenied(undefined)).toBe(false)
  })
})

const baseContext: ErrorReportContext = {
  error: 'Run failed: connection reset',
  appVersion: '0.5.1',
  platform: 'darwin',
  frameworkName: 'Claude Code',
  providerName: 'Anthropic',
  model: 'claude-opus-4',
  runtimeVersions: { electron: '30.0.0', chrome: '124', node: '20.11' }
}

describe('osLabelForPlatform', () => {
  it('maps known platforms to human-readable names', () => {
    expect(osLabelForPlatform('win32')).toBe('Windows')
    expect(osLabelForPlatform('linux')).toBe('Linux')
    expect(osLabelForPlatform('darwin')).toBe('macOS')
  })

  it('returns undefined for an unknown platform', () => {
    expect(osLabelForPlatform(undefined)).toBeUndefined()
    expect(osLabelForPlatform('sunos')).toBeUndefined()
  })
})

describe('formatProviderModel', () => {
  it('joins provider and model when both are present', () => {
    expect(formatProviderModel(baseContext)).toBe('Anthropic · claude-opus-4')
  })

  it('falls back to provider name, then model, then Unknown', () => {
    expect(formatProviderModel({ error: 'x', providerName: 'Anthropic' })).toBe('Anthropic')
    expect(formatProviderModel({ error: 'x', model: 'gpt-4o' })).toBe('gpt-4o')
    expect(formatProviderModel({ error: 'x' })).toBe('Unknown')
  })
})

describe('buildEnvironmentBlock', () => {
  it('renders every known field as a labelled line', () => {
    const block = buildEnvironmentBlock(baseContext)
    expect(block).toContain('- App version: 0.5.1')
    expect(block).toContain('- Agent framework: Claude Code')
    expect(block).toContain('- Provider / model: Anthropic · claude-opus-4')
    expect(block).toContain('- Runtime: Electron 30.0.0, Chrome 124, Node 20.11')
  })

  it('omits the runtime line when no versions are known', () => {
    const block = buildEnvironmentBlock({ error: 'x', appVersion: '1.0.0' })
    expect(block).not.toContain('- Runtime:')
    expect(block).toContain('- App version: 1.0.0')
    expect(block).toContain('- Operating system: Unknown')
  })
})

describe('buildErrorReportText', () => {
  it('includes the error, environment, and a local-log note', () => {
    const text = buildErrorReportText(baseContext)
    expect(text).toContain('Run failed: connection reset')
    expect(text).toContain('## Environment')
    expect(text).toContain('The runtime log is not included automatically')
  })

  it('degrades to a placeholder when the error string is blank', () => {
    expect(buildErrorReportText({ error: '   ' })).toContain('A run failed with no error message.')
  })

  it('keeps the full error text for copy details', () => {
    const longError = 'z'.repeat(12000)
    const text = buildErrorReportText({ ...baseContext, error: longError })
    expect(text).toContain(longError)
  })
})

describe('run failure presentation helpers', () => {
  it('recognizes the gateway insufficiency copy regardless of wrapper prefix', () => {
    expect(
      classifySomaRunFailure(
        'Internal error: API Error: 400 The available credit balance is insufficient.'
      )
    ).toBe('insufficient-balance')
    expect(classifySomaRunFailure('insufficient_balance')).toBe('insufficient-balance')
    expect(isInsufficientBalanceRunFailure('The credit balance is insufficient.')).toBe(true)
  })

  it('extracts temporary Soma gateway 5xx statuses but leaves client errors alone', () => {
    expect(
      classifySomaRunFailure(
        'API Error: 524 The Soma model gateway returned status 524. This is a server-side issue, usually temporary.'
      )
    ).toEqual({ kind: 'gateway-unavailable', status: 524 })
    expect(
      classifySomaRunFailure(
        'API Error: 521 The Soma model gateway returned status 521. This is a server-side issue, usually temporary.'
      )
    ).toEqual({ kind: 'gateway-unavailable', status: 521 })
    expect(classifySomaRunFailure('The Soma model gateway returned status 401.')).toBeUndefined()
  })

  it('classifies Soma Agent provider failures carried in ACP details', () => {
    expect(classifySomaRunFailure('Chat Completions HTTP 502')).toEqual({
      kind: 'model-provider-unavailable',
      status: 502
    })
    expect(classifySomaRunFailure('Internal error: Responses HTTP 401')).toEqual({
      kind: 'model-provider-rejected',
      status: 401
    })
    expect(classifySomaRunFailure('Messages HTTP 413')).toEqual({
      kind: 'request-too-large',
      status: 413
    })
    expect(classifySomaRunFailure('Chat Completions network error')).toBe(
      'model-provider-connection-failed'
    )
    expect(classifySomaRunFailure('Chat Completions HTTP 402')).toBe('insufficient-balance')
    expect(classifySomaRunFailure('Chat Completions protocol error')).toBe('model-request-failed')
  })

  it('recognizes the user-facing provider copy produced by the main process', () => {
    expect(
      classifySomaRunFailure(
        'The model provider is temporarily unavailable (HTTP 502). Please try again in a moment.'
      )
    ).toEqual({ kind: 'model-provider-unavailable', status: 502 })
    expect(
      classifySomaRunFailure(
        'The model provider rejected the request (HTTP 403). Check the model credentials or settings, then retry.'
      )
    ).toEqual({ kind: 'model-provider-rejected', status: 403 })
    expect(
      classifySomaRunFailure(
        'The request is too large for the model provider (HTTP 413). Start a new Session, or compact this one, then retry.'
      )
    ).toEqual({ kind: 'request-too-large', status: 413 })
  })

  it('classifies MCP startup timeouts separately from provider failures', () => {
    expect(
      classifySomaRunFailure('Timed out waiting for MCP servers: open-science-skills')
    ).toBe('mcp-startup-timeout')
    expect(
      classifySomaRunFailure(
        "Soma's Skills or planning service did not finish starting in time. Try again; if it keeps happening, restart Soma."
      )
    ).toBe('mcp-startup-timeout')
  })

  it('recognizes a bridge fetch failure and keeps its loopback address out of the message', () => {
    const error =
      'Internal error: API Error: 502 TypeError: fetch failed. This is a server-side issue, usually temporary — try again in a moment. If it persists, check your inference gateway (127.0.0.1:34497).'
    expect(classifySomaRunFailure(error)).toBe('gateway-connection-failed')
    const normalized = normalizeRunFailureError(error)
    expect(normalized).not.toContain('127.0.0.1')
    expect(normalized).not.toContain('inference gateway')
  })

  it('removes loopback bridge instructions from fallback errors', () => {
    const error =
      'API Error: 524 The Soma model gateway returned status 524. This is a server-side issue, usually temporary — try again in a moment. If it persists, check your inference gateway (127.0.0.1:12104).'
    const normalized = normalizeRunFailureError(error)
    expect(normalized).not.toContain('127.0.0.1')
    expect(normalized).not.toContain('inference gateway')
    expect(normalized).toContain('usually temporary')
  })

  it('redacts local paths and credentials from a support email', () => {
    const report = sanitizeErrorForSupport(
      'Bearer abc.def.ghi failed at C:\\Users\\researcher\\study\\data.csv; key sk-abcdefghijklmnop'
    )
    expect(report).not.toContain('abc.def.ghi')
    expect(report).not.toContain('researcher')
    expect(report).not.toContain('sk-abcdefghijklmnop')
    expect(report).toContain('Bearer [REDACTED]')
    expect(report).toContain('sk-[REDACTED]')
  })
})

describe('buildErrorReportMailto', () => {
  it('pre-addresses a complete support report and keeps loopback details out of it', () => {
    const url = buildErrorReportMailto(
      {
        ...baseContext,
        error:
          'API Error: 524 The Soma model gateway returned status 524. If it persists, check your inference gateway (127.0.0.1:12104).'
      },
      'support@example.com'
    )
    expect(url.startsWith('mailto:support@example.com?')).toBe(true)
    const parsed = new URL(url)
    expect(parsed.searchParams.get('subject')).toContain('[Soma] Error report')
    const body = parsed.searchParams.get('body') ?? ''
    expect(body).toContain('## Environment')
    expect(body).toContain('- App version: 0.5.1')
    expect(body).not.toContain('127.0.0.1')
    expect(body).not.toContain('inference gateway')
  })
})

describe('resolveSessionSubject', () => {
  const providers = [
    { id: 'p1', name: 'Anthropic' },
    { id: 'ssh:box', name: 'Remote Box' }
  ]
  const frameworks = [
    { id: 'claude-code', displayName: 'Claude Code' },
    { id: 'codex', displayName: 'Codex' }
  ]

  it('resolves framework, provider, and model from the failed session', () => {
    const resolved = resolveSessionSubject(
      {
        agentFrameworkId: 'claude-code',
        agentBackendId: 'claude-code:p1',
        model: 'claude-opus-4'
      },
      providers,
      frameworks
    )
    expect(resolved).toEqual({
      frameworkName: 'Claude Code',
      providerName: 'Anthropic',
      model: 'claude-opus-4'
    })
  })

  it('splits backendId on the first colon so provider ids containing colons survive', () => {
    const resolved = resolveSessionSubject(
      { agentFrameworkId: 'codex', agentBackendId: 'codex:ssh:box', model: 'gpt-x' },
      providers,
      frameworks
    )
    expect(resolved.providerName).toBe('Remote Box')
    expect(resolved.model).toBe('gpt-x')
  })

  it('maps a Codex subscription backend id to the consolidated renderer provider', () => {
    const resolved = resolveSessionSubject(
      {
        agentFrameworkId: 'codex',
        agentBackendId: `codex:${CODEX_SHARED_PROVIDER_ID}`,
        model: 'gpt-5.6-sol'
      },
      [{ id: CODEX_SUBSCRIPTION_PROVIDER_ID, name: 'Codex subscription' }],
      frameworks
    )

    expect(resolved).toEqual({
      frameworkName: 'Codex',
      providerName: 'Codex subscription',
      model: 'gpt-5.6-sol'
    })
  })

  it('omits the model when the failed session has no model snapshot', () => {
    const resolved = resolveSessionSubject(
      { agentFrameworkId: 'claude-code', agentBackendId: 'claude-code:p1' },
      providers,
      frameworks
    )
    expect(resolved.providerName).toBe('Anthropic')
    expect(resolved.model).toBeUndefined()
  })

  it('keeps the run model when the backend snapshot is unavailable', () => {
    const resolved = resolveSessionSubject(
      { agentFrameworkId: 'codex', model: 'gpt-5.6-sol' },
      providers,
      frameworks
    )

    expect(resolved).toEqual({ frameworkName: 'Codex', model: 'gpt-5.6-sol' })
  })

  it('uses the failed session model instead of the current model selection', () => {
    const resolved = resolveSessionSubject(
      {
        agentFrameworkId: 'claude-code',
        agentBackendId: 'claude-code:p1',
        model: 'model-used-by-failed-run'
      },
      providers,
      frameworks
    )

    expect(resolved.model).toBe('model-used-by-failed-run')
  })

  it('falls back to the raw framework id when it is unknown, and tolerates missing ids', () => {
    expect(resolveSessionSubject({ agentFrameworkId: 'mystery' }, providers, [])).toEqual({
      frameworkName: 'mystery'
    })
    expect(resolveSessionSubject({}, providers, frameworks)).toEqual({
      frameworkName: undefined
    })
  })

  it('yields no provider name when the session provider is gone from the list', () => {
    const resolved = resolveSessionSubject(
      {
        agentFrameworkId: 'claude-code',
        agentBackendId: 'claude-code:deleted',
        model: 'm'
      },
      providers,
      frameworks
    )
    expect(resolved.providerName).toBeUndefined()
    // The session's model remains accurate even when its provider record was later deleted.
    expect(resolved.model).toBe('m')
  })
})

describe('Soma gateway error localization', () => {
  it('maps actionable gateway failures to stable copy keys', () => {
    expect(
      somaGatewayErrorKey(
        'API Error: 403 {"error":{"code":"trial_model_not_eligible","message":"The active trial credit can only be used with its configured models."}}'
      )
    ).toBe(
      'Your trial credit only works with DeepSeek Flash. Switch models, or top up to use other models.'
    )
    expect(somaGatewayErrorKey('The model service is at capacity. Retry shortly.')).toBe(
      'The model service is busy right now. Try again in a moment.'
    )
    expect(somaGatewayErrorKey('No model upstream is currently available.')).toBe(
      'The Soma model service is temporarily unavailable. Try again in a moment.'
    )
    expect(somaGatewayErrorKey('The upstream model was not found.')).toBe(
      'This model is not available right now. Switch to another model.'
    )
    expect(
      somaGatewayErrorKey(
        'This request is too large for the model gateway (5 MB of 4 MB). Start a new Session, or compact this one, then retry.'
      )
    ).toBe(
      'This Session has grown past the model request size limit. Start a new Session, or compact this one, then retry.'
    )
  })

  it('leaves unrelated failures untouched', () => {
    expect(
      somaGatewayErrorKey('Connection lost — Resume to reconnect and continue.')
    ).toBeUndefined()
    expect(somaGatewayErrorKey(undefined)).toBeUndefined()
  })
})
