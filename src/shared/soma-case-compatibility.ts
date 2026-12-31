import type { SomaCasePackage } from './soma-case-package'
import { compareVersions } from './update'

export type SomaCaseCompatibilityIssueCode =
  | 'soma-version-too-old'
  | 'operating-system-unsupported'
  | 'runtime-unsupported'

export type SomaCaseCompatibilityIssue = Readonly<{
  code: SomaCaseCompatibilityIssueCode
  message: string
}>

export type SomaCaseCompatibilityContext = Readonly<{
  somaVersion: string
  platform: NodeJS.Platform
}>

const caseOperatingSystem = (platform: NodeJS.Platform): 'windows' | 'macos' | 'linux' | null => {
  if (platform === 'win32') return 'windows'
  if (platform === 'darwin') return 'macos'
  if (platform === 'linux') return 'linux'
  return null
}

export const checkSomaCaseCompatibility = (
  casePackage: Pick<SomaCasePackage, 'compatibility'>,
  context: SomaCaseCompatibilityContext
): readonly SomaCaseCompatibilityIssue[] => {
  const issues: SomaCaseCompatibilityIssue[] = []
  if (compareVersions(context.somaVersion, casePackage.compatibility.somaMinVersion) < 0) {
    issues.push({
      code: 'soma-version-too-old',
      message: `This case requires Soma ${casePackage.compatibility.somaMinVersion} or newer; this installation is ${context.somaVersion}.`
    })
  }
  const operatingSystem = caseOperatingSystem(context.platform)
  if (
    !operatingSystem ||
    !casePackage.compatibility.operatingSystems.includes(operatingSystem)
  ) {
    issues.push({
      code: 'operating-system-unsupported',
      message: `This case supports ${casePackage.compatibility.operatingSystems.join(', ')}; this host is ${context.platform}.`
    })
  }
  const unsupportedRuntimes = casePackage.compatibility.runtimes.filter(
    (runtime) => runtime === 'r' || runtime === 'other'
  )
  if (unsupportedRuntimes.length > 0) {
    issues.push({
      code: 'runtime-unsupported',
      message: `This Soma build cannot prove a compatible runtime for: ${unsupportedRuntimes.join(', ')}.`
    })
  }
  return issues
}

export class SomaCaseCompatibilityError extends Error {
  readonly issues: readonly SomaCaseCompatibilityIssue[]

  constructor(issues: readonly SomaCaseCompatibilityIssue[]) {
    super(issues.map(({ message }) => message).join(' '))
    this.name = 'SomaCaseCompatibilityError'
    this.issues = issues
  }
}

export const assertSomaCaseCompatibility = (
  casePackage: Pick<SomaCasePackage, 'compatibility'>,
  context: SomaCaseCompatibilityContext
): void => {
  const issues = checkSomaCaseCompatibility(casePackage, context)
  if (issues.length > 0) throw new SomaCaseCompatibilityError(issues)
}
