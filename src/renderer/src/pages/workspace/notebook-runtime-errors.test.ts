import { describe, expect, it } from 'vitest'

import {
  describeNotebookSetupFailure,
  describeNotebookSetupFailureDetails,
  resolveNotebookRuntimeFailure
} from './notebook-runtime-errors'

describe('notebook runtime error presentation', () => {
  it.each([
    ['RUNTIME_REPAIR_REQUIRED: the bound r runtime failed', 'repair-required', 'runtimes'],
    ['RUNTIME_BINDING_CHANGED: changed while queued', 'runtime-changed', undefined],
    ['RUNTIME_BINDING_UNAVAILABLE: missing', 'runtime-unavailable', 'runtimes'],
    ['RUNTIME_RECOVERY_BLOCKED: recovery is blocked', 'recovery-blocked', 'runtimes'],
    ['AGENT_ENVIRONMENT_CREATION_DISABLED: disabled', 'environment-creation-disabled', 'runtimes'],
    ['No enabled r runtime: choose one', 'no-enabled-runtime', 'runtimes'],
    ['KERNEL_STARTUP_FENCE: ownership', 'kernel-startup-fenced', undefined]
  ])('classifies %s without exposing its internal code', (raw, kind, settingsPanel) => {
    const failure = resolveNotebookRuntimeFailure(raw)
    expect(failure?.kind).toBe(kind)
    expect(failure?.settingsPanel).toBe(settingsPanel)
  })

  it('does not rewrite ordinary analysis errors', () => {
    expect(resolveNotebookRuntimeFailure("Error in plot(): object 'x' not found")).toBeUndefined()
  })

  it.each([
    [
      "ModuleNotFoundError: No module named 'scanpy'",
      'missing-python-package',
      { module: 'scanpy' }
    ],
    [
      "Error: there is no package called \u2018Seurat\u2019",
      'missing-r-package',
      { module: 'Seurat' }
    ],
    [
      'Notebook execution timed out after 1800000ms.',
      'notebook-timeout',
      undefined
    ],
    [
      'Shell command timed out after 120000ms and was killed.',
      'shell-timeout',
      undefined
    ],
    [
      "network access to 'example.com' is denied",
      'network-host-denied',
      { host: 'example.com' }
    ],
    [
      'NETWORK_DOMAIN_DENIED: api.github.com',
      'network-host-denied',
      { host: 'api.github.com' }
    ],
    [
      'network access is not allowed in this session',
      'network-denied',
      undefined
    ]
  ])('classifies dynamic failure %s with its user-facing values', (raw, kind, values) => {
    const failure = resolveNotebookRuntimeFailure(raw)
    expect(failure?.kind).toBe(kind)
    expect(failure?.values).toEqual(values)
  })

  it.each([
    ['ENOSPC: no space left on device', 'free disk space'],
    ['EACCES: permission denied', 'folder permissions'],
    ['network timeout while downloading', 'connection']
  ])('turns setup diagnostics into actionable copy: %s', (raw, expected) => {
    const message = describeNotebookSetupFailure(raw)
    expect(message).toContain(expected)
    expect(message).not.toMatch(/ENOSPC|EACCES|timeout/i)
  })

  it('names the disk preflight without exposing the internal code', () => {
    const failure = describeNotebookSetupFailureDetails(
      'INSUFFICIENT_DISK_SPACE: C:\\ has 800 MB available but 2048 MB is required'
    )
    expect(failure.key).toContain('{{required}}')
    expect(failure.values).toEqual({ required: '2.0 GB', available: '800 MB' })
    expect(failure.key).not.toContain('INSUFFICIENT_DISK_SPACE')
  })

  it('reports the real R environment requirement instead of a rounded-down value', () => {
    const failure = describeNotebookSetupFailureDetails(
      'INSUFFICIENT_DISK_SPACE: C:\\ has 800 MB available but 3072 MB is required'
    )
    expect(failure.values).toEqual({ required: '3.0 GB', available: '800 MB' })
  })

  it.each([
    [
      'UNABLE_TO_VERIFY_LEAF_SIGNATURE: certificate verify failed',
      'certificate'
    ],
    ['ECONNREFUSED 127.0.0.1:7897 proxy request failed', 'proxy'],
    ['getaddrinfo ENOTFOUND statics.aipoch.com', 'offline'],
    ['manifest request failed (403)', 'Soma service issue'],
    ['Shell command timed out after 120000ms', 'time limit']
  ])('explains %s in user terms', (raw, expected) => {
    const failure = describeNotebookSetupFailureDetails(raw)
    expect(failure.key.toLowerCase()).toContain(expected.toLowerCase())
    expect(failure.key).not.toMatch(/ECONNREFUSED|ENOTFOUND|UNABLE_TO_VERIFY|\b403\b/)
  })

  it.each([
    [
      'Managed python 3.12 pack exceeds the Windows path budget for default-python; choose a shorter data-root path.',
      'path is too long'
    ],
    [
      'No trusted writable package cache fits the managed runtime path budget. Rejected: D:\\a-very-long-folder',
      'package-cache location'
    ],
    ['EBUSY: resource busy or locked', 'antivirus'],
    [
      'The notebook runtime is unavailable: micromamba was not found. In a packaged build it ships with the app.',
      'analysis engine is missing'
    ],
    [
      'No verified runtime pack is available to upgrade default-r (r 4.4). Connect to the runtime CDN or provide an offline bundle.',
      'default python environment is already included'
    ]
  ])('explains Windows user-machine setup failures: %s', (raw, expected) => {
    const failure = describeNotebookSetupFailureDetails(raw)
    expect(failure.key.toLowerCase()).toContain(expected.toLowerCase())
    expect(failure.key).not.toMatch(/path budget|EBUSY|D:\\a-very-long-folder/)
  })
})
