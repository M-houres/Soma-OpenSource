import type { TFunction } from 'i18next'

import type { EnvironmentCheckItem } from '../../../../shared/settings'
import { CLAUDE_CLI_INCOMPATIBLE_MESSAGE } from '../../../../shared/claude-runtime'

const localizedLabel = (check: EnvironmentCheckItem, t: TFunction): string => {
  switch (check.id) {
    case 'system':
      return t('System compatibility')
    case 'storage':
      return t('App storage permission')
    case 'secure-storage':
      return t('Secure credential storage')
    case 'install-network':
      return t('Installation network')
    default:
      return check.label
  }
}

const localizeHostEnvironmentCheck = (
  check: EnvironmentCheckItem,
  t: TFunction
): EnvironmentCheckItem => {
  if (check.summary === CLAUDE_CLI_INCOMPATIBLE_MESSAGE) {
    return {
      ...check,
      summary: t('Runtime repair required')
    }
  }
  switch (check.presentation?.kind) {
    case 'system-supported':
      return {
        ...check,
        label: localizedLabel(check, t),
        summary: t('{{platform}} {{architecture}} is supported.', {
          platform: check.presentation.platform,
          architecture: check.presentation.architecture
        }),
        detail: t(
          'Automatic setup uses an app-managed runtime and does not require administrator access.'
        )
      }
    case 'system-baseline-supported':
      return {
        ...check,
        label: localizedLabel(check, t),
        summary: t(
          '{{platform}} {{architecture}} is supported — the baseline build will be installed.',
          {
            platform: check.presentation.platform,
            architecture: check.presentation.architecture
          }
        ),
        detail: t(
          'This CPU lacks AVX2, so automatic setup installs the app-managed baseline runtime. No administrator access is required.'
        )
      }
    case 'system-detected-runtime':
      return {
        ...check,
        label: localizedLabel(check, t),
        summary: t('{{platform}} {{architecture}} can use the detected {{runtime}} runtime.', {
          platform: check.presentation.platform,
          architecture: check.presentation.architecture,
          runtime: check.presentation.runtime
        })
      }
    case 'system-no-installer':
      return {
        ...check,
        label: localizedLabel(check, t),
        summary: t('{{platform}} {{architecture}} has no automatic installer package.', {
          platform: check.presentation.platform,
          architecture: check.presentation.architecture
        })
      }
    case 'storage-writable':
      return {
        ...check,
        label: localizedLabel(check, t),
        summary: t('Soma can write to its private data folder.')
      }
    case 'storage-unwritable':
      return {
        ...check,
        label: localizedLabel(check, t),
        summary: t('Soma cannot write to its private data folder.')
      }
    case 'file-credential-storage':
      return {
        ...check,
        label: localizedLabel(check, t),
        summary: t(
          'File credential storage is enabled. New and updated credentials are stored unencrypted in local application files. Existing encrypted credentials are not migrated.'
        )
      }
    case 'secure-storage-available':
      return {
        ...check,
        label: localizedLabel(check, t),
        summary: t('The operating-system credential vault is available.')
      }
    case 'secure-storage-unavailable':
      return {
        ...check,
        label: localizedLabel(check, t),
        // Managed models and the customer onboarding flow do not require local credentials. Avoid
        // implying that the customer must configure an API key before continuing.
        summary: t('The operating-system credential vault is unavailable.'),
        detail: undefined
      }
    case 'install-network-runtime-present':
      return {
        ...check,
        label: localizedLabel(check, t),
        summary: t('No download is needed because {{runtime}} is already installed.', {
          runtime: check.presentation.runtime
        })
      }
    case 'install-network-registry-available':
      return {
        ...check,
        label: localizedLabel(check, t),
        summary: t('{{registry}} is the fastest reachable source.', {
          registry:
            check.presentation.registry === 'npmjs'
              ? t('official npm registry')
              : t('China-friendly npmmirror')
        }),
        detail: t(
          'Measured {{latencyMs}} ms. The other trusted source remains available as an automatic fallback.',
          { latencyMs: check.presentation.latencyMs }
        )
      }
    case 'install-network-unreachable':
      return {
        ...check,
        label: localizedLabel(check, t),
        summary: t(
          'The startup source probe did not answer. Soma will still try both trusted download sources.'
        ),
        detail: t(
          'The real install uses resumable downloads and an automatic registry fallback. A network, proxy, VPN, or firewall error is reported if both sources fail.'
        )
      }
    default:
      return check
  }
}

export { localizeHostEnvironmentCheck }
