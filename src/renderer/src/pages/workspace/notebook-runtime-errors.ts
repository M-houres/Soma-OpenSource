type NotebookRuntimeFailureKind =
  | 'repair-required'
  | 'runtime-changed'
  | 'runtime-unavailable'
  | 'recovery-blocked'
  | 'mutation-blocked'
  | 'environment-creation-disabled'
  | 'no-enabled-runtime'
  | 'kernel-startup-fenced'
  | 'missing-python-package'
  | 'missing-r-package'
  | 'notebook-timeout'
  | 'shell-timeout'
  | 'network-host-denied'
  | 'network-denied'

export type NotebookRuntimeFailure = {
  kind: NotebookRuntimeFailureKind
  messageKey: string
  values?: Record<string, string>
  settingsPanel?: 'runtimes'
}

export type NotebookSetupFailureCopy = {
  key: string
  values?: Record<string, string>
}

const RUNTIME_FAILURES: ReadonlyArray<{
  kind: NotebookRuntimeFailureKind
  pattern: RegExp
  messageKey: string
  settingsPanel?: 'runtimes'
}> = [
  {
    kind: 'runtime-changed',
    pattern: /\bRUNTIME_BINDING_CHANGED\b/,
    messageKey: 'The analysis runtime changed while this cell was waiting. Run the cell again.'
  },
  {
    kind: 'repair-required',
    pattern: /\bRUNTIME_REPAIR_REQUIRED\b/,
    messageKey:
      'The selected analysis runtime needs repair before it can run this cell. Open Runtime settings, repair it, then try again.',
    settingsPanel: 'runtimes'
  },
  {
    kind: 'runtime-unavailable',
    pattern: /\bRUNTIME_BINDING_UNAVAILABLE\b/,
    messageKey:
      'The analysis runtime selected for this Notebook is no longer available. Choose another runtime in Settings, then run the cell again.',
    settingsPanel: 'runtimes'
  },
  {
    kind: 'mutation-blocked',
    pattern: /\bMANAGED_RUNTIME_MUTATION_BLOCKED\b/,
    messageKey:
      'Soma could not change the analysis runtime while this Notebook is using it. Close this cell, finish the runtime update, then try again.',
    settingsPanel: 'runtimes'
  },
  {
    kind: 'environment-creation-disabled',
    pattern: /\bAGENT_ENVIRONMENT_CREATION_DISABLED\b/,
    messageKey:
      'Soma cannot create the missing analysis environment because environment creation is turned off. Enable it in Runtime settings, then try again.',
    settingsPanel: 'runtimes'
  },
  {
    kind: 'no-enabled-runtime',
    pattern: /\bNo enabled (?:python|r) runtime\b/i,
    messageKey:
      'No analysis runtime is enabled for this language. Enable one in Runtime settings, then run the cell again.',
    settingsPanel: 'runtimes'
  },
  {
    kind: 'kernel-startup-fenced',
    pattern: /\bKERNEL_STARTUP_FENCE\b/,
    messageKey:
      'Soma could not safely restart the analysis engine. Close and reopen Soma, then try again.'
  },
  {
    kind: 'recovery-blocked',
    pattern: /\bRUNTIME_RECOVERY_BLOCKED\b/,
    messageKey:
      'Soma is still recovering from an interrupted runtime setup. Open Runtime settings to review recovery or restart Soma, then try again.',
    settingsPanel: 'runtimes'
  }
]

const PYTHON_MISSING_PACKAGE_PATTERN =
  /\bModuleNotFoundError:\s*No module named\s+['"]([^'"]+)['"]/i
const R_MISSING_PACKAGE_PATTERN =
  /\bthere is no package called\s+[\u2018\u2019'"]([^\u2018\u2019'"]+)[\u2018\u2019'"]/i
const NOTEBOOK_TIMEOUT_PATTERN = /\bNotebook execution timed out after\s+\d+\s*ms\./i
const SHELL_TIMEOUT_PATTERN = /\bShell command timed out after\s+\d+\s*ms\b/i
const NETWORK_HOST_DENIED_PATTERNS = [
  /\bnetwork access to\s+['"]?([A-Za-z0-9._-]+)['"]?\s+(?:is\s+)?(?:denied|not allowed)/i,
  /\b(?:domain|host)\s+['"]?([A-Za-z0-9._-]+)['"]?\s+(?:is\s+)?not allowed/i,
  /\bNETWORK_(?:DOMAIN_)?DENIED:?\s*([A-Za-z0-9._-]+)?/i
] as const
const NETWORK_DENIED_PATTERN =
  /\b(?:network access|network) (?:is )?(?:denied|not allowed|blocked)\b|\bNETWORK_ACCESS_DENIED\b/i

const resolveDynamicNotebookFailure = (
  message: string
): NotebookRuntimeFailure | undefined => {
  const python = PYTHON_MISSING_PACKAGE_PATTERN.exec(message)
  if (python) {
    return {
      kind: 'missing-python-package',
      messageKey:
        'This analysis environment does not include the Python package {{module}}. Ask Soma to install it in this environment, then run the cell again.',
      values: { module: python[1] }
    }
  }

  const r = R_MISSING_PACKAGE_PATTERN.exec(message)
  if (r) {
    return {
      kind: 'missing-r-package',
      messageKey:
        'This analysis environment does not include the R package {{module}}. Ask Soma to install it in this environment, then run the cell again.',
      values: { module: r[1] }
    }
  }

  if (NOTEBOOK_TIMEOUT_PATTERN.test(message)) {
    return {
      kind: 'notebook-timeout',
      messageKey:
        'This Notebook run exceeded its time limit and was stopped. Split the work into smaller steps, then run it again.'
    }
  }

  if (SHELL_TIMEOUT_PATTERN.test(message)) {
    return {
      kind: 'shell-timeout',
      messageKey:
        'This command exceeded its time limit and was stopped. Split the command into smaller steps, then run it again.'
    }
  }

  for (const pattern of NETWORK_HOST_DENIED_PATTERNS) {
    const match = pattern.exec(message)
    if (!match) continue
    return match[1]
      ? {
          kind: 'network-host-denied',
          messageKey:
            'This run needs network access to {{host}}, but that destination is not allowed in the current session. Allow it in Network settings, then retry.',
          values: { host: match[1] }
        }
      : {
          kind: 'network-denied',
          messageKey:
            'This run needs network access, but network access is not allowed in the current session. Allow it in Network settings, then retry.'
        }
  }

  if (NETWORK_DENIED_PATTERN.test(message)) {
    return {
      kind: 'network-denied',
      messageKey:
        'This run needs network access, but network access is not allowed in the current session. Allow it in Network settings, then retry.'
    }
  }

  return undefined
}

export const resolveNotebookRuntimeFailure = (
  text: string | null | undefined
): NotebookRuntimeFailure | undefined => {
  const message = text?.trim()
  if (!message) return undefined
  const dynamic = resolveDynamicNotebookFailure(message)
  if (dynamic) return dynamic
  const match = RUNTIME_FAILURES.find(({ pattern }) => pattern.test(message))
  if (!match) return undefined
  return {
    kind: match.kind,
    messageKey: match.messageKey,
    ...(match.settingsPanel ? { settingsPanel: match.settingsPanel } : {})
  }
}

const DISK_PREFLIGHT_PATTERN =
  /\bINSUFFICIENT_DISK_SPACE\b[\s\S]*?\bhas\s+(\d+)\s*MB available but\s+(\d+)\s*MB is required/i

const humanFileSize = (bytes: number): string => {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`
  if (bytes >= 1024 * 1024) return `${Math.ceil(bytes / (1024 * 1024))} MB`
  return `${Math.ceil(bytes / 1024)} KB`
}

// Setup failures arrive from several layers with different technical wording. Classify only the
// stable, user-actionable families and otherwise use a neutral recovery sentence; raw diagnostics
// stay in logs rather than becoming the primary UI copy. The returned key is translated by the
// caller; values carry the measured sizes or package names without exposing the internal error code.
export const describeNotebookSetupFailureDetails = (
  text: string | null | undefined
): NotebookSetupFailureCopy => {
  const runtimeFailure = resolveNotebookRuntimeFailure(text)
  if (runtimeFailure) {
    return {
      key: runtimeFailure.messageKey,
      ...(runtimeFailure.values ? { values: runtimeFailure.values } : {})
    }
  }

  const message = text?.trim() ?? ''
  const disk = DISK_PREFLIGHT_PATTERN.exec(message)
  if (/\bINSUFFICIENT_DISK_SPACE\b/.test(message)) {
    if (disk) {
      return {
        key: 'Soma needs about {{required}} of free space to prepare this analysis environment, but only {{available}} is available. Free up space and retry.',
        values: {
          required: humanFileSize(Number(disk[2]) * 1024 * 1024),
          available: humanFileSize(Number(disk[1]) * 1024 * 1024)
        }
      }
    }
    return {
      key: 'This computer needs more free disk space before Soma can prepare the analysis environment. Free up some space on the system drive, then retry.'
    }
  }
  if (/\b(?:ENOSPC|no space|disk full|not enough space|quota exceeded)\b/i.test(message)) {
    return {
      key: 'Soma ran out of free disk space while preparing the analysis environment. Free some space, then retry.'
    }
  }
  if (
    /\b(?:exceeds the (?:conservative )?Windows (?:environment )?path budget|choose a shorter (?:data-root|name))\b/i.test(
      message
    )
  ) {
    return {
      key: 'The data folder path is too long for Windows to create the analysis environment safely. Choose a shorter data folder (for example D:\\Soma) in Settings → Storage, then retry.'
    }
  }
  if (/\bNo trusted writable package cache fits the managed runtime path budget\b/i.test(message)) {
    return {
      key: 'Soma could not find a safe package-cache location because the data folder path is too long or not writable. Choose a shorter folder on a local drive (for example D:\\Soma), then retry.'
    }
  }
  if (
    /\b(?:EBUSY|resource busy|being used by another process|locked by another process)\b/i.test(
      message
    )
  ) {
    return {
      key: "Another program, often antivirus or a previous run, is using the analysis environment files. Wait a moment, or add Soma to your security software's exclusions, then retry."
    }
  }
  if (/\bmicromamba was not found\b|\bnotebook runtime is unavailable\b/i.test(message)) {
    return {
      key: "Soma's analysis engine is missing from this installation. Reinstall Soma, or allow Soma's files in your security software, then retry."
    }
  }
  if (/\b(?:EACCES|EPERM|permission denied|access denied|read-only file system)\b/i.test(message)) {
    return {
      key: 'Soma could not write to the analysis environment folder. Check folder permissions, then retry.'
    }
  }
  if (
    /\b(?:CERT_|UNABLE_TO_VERIFY_LEAF_SIGNATURE|SELF_SIGNED_CERT|ERR_CERT|ERR_TLS|certificate|TLS handshake|SSL)\b/i.test(
      message
    )
  ) {
    return {
      key: "Soma could not verify the download server's certificate. A company proxy or security software may be inspecting HTTPS. Use a direct network or ask IT to trust the Soma download site, then retry."
    }
  }
  if (/\b(?:proxy|ECONNREFUSED|127\.0\.0\.1:\d+)\b/i.test(message)) {
    return {
      key: 'Soma could not connect through the configured proxy. Check the proxy address and port, or disable the proxy and retry.'
    }
  }
  // Checked before the generic "offline" rule: the provisioner's no-source message contains the
  // phrase "offline bundle", which would otherwise mask the actionable explanation.
  if (/\bNo verified runtime pack is available\b/i.test(message)) {
    return {
      key: 'Soma could not download this analysis runtime. The default Python environment is already included; R and other Python versions need a one-time download. Check your connection and retry later, or contact support if it keeps failing.'
    }
  }
  if (/\b(?:offline|ENOTFOUND|EAI_AGAIN|getaddrinfo|DNS)\b/i.test(message)) {
    return {
      key: 'This computer appears to be offline. Connect to the internet and retry.'
    }
  }
  if (/HTTP\s+(?:403|404)\b|manifest request failed \((?:403|404)\)/i.test(message)) {
    return {
      key: 'The analysis environment download is unavailable right now. This is a Soma service issue, not a problem with your computer. Retry later or contact support.'
    }
  }
  if (/\b(?:ETIMEDOUT|timed out|timeout|stalled|stall)\b/i.test(message)) {
    return {
      key: 'The analysis environment download timed out. Check your connection and retry; downloaded parts are kept.'
    }
  }
  if (/\b(?:network|download|fetch|ECONN|ENET|HTTP)\b/i.test(message)) {
    return {
      key: 'Soma could not finish downloading the analysis environment. Check your connection or proxy, then retry.'
    }
  }
  return {
    key: 'Soma could not finish preparing the analysis environment. Retry, or open Runtime settings to review the setup.'
  }
}

export const describeNotebookSetupFailure = (text: string | null | undefined): string =>
  describeNotebookSetupFailureDetails(text).key
