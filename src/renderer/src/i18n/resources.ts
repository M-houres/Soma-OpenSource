import {
  COMMON_NAMESPACE,
  createNamespacedResource,
  RENDERER_NAMESPACE
} from '../../../shared/i18n/core'
import {
  common as zhHansCommon,
  renderer as zhHansRenderer
} from '../../../shared/i18n/locales/zh-Hans.json'

export {
  englishSourceFallbackPostProcessor,
  hasValidTagStructure,
  sanitizeCatalog,
  somaBrandPostProcessor
} from '../../../shared/i18n/core'

export const DEFAULT_NAMESPACE = RENDERER_NAMESPACE

export const resources = {
  'zh-Hans': createNamespacedResource({
    [COMMON_NAMESPACE]: zhHansCommon,
    [RENDERER_NAMESPACE]: zhHansRenderer
  })
} as const
