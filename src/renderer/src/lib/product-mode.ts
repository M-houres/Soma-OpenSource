type ProductModeEnvironment = {
  PROD?: boolean
  VITE_SOMA_ALLOW_CUSTOM_PROVIDERS?: string
}

// Customer builds expose only Soma-managed models. The provider/key/API-base plumbing stays in the
// shared and main-process layers for internal builds and future enterprise deployments; this gate
// only controls the ordinary customer surface.
export const isManagedModelsOnlyMode = (environment: ProductModeEnvironment): boolean =>
  environment.PROD === true && environment.VITE_SOMA_ALLOW_CUSTOM_PROVIDERS !== '1'

export const SOMA_MANAGED_MODELS_ONLY = isManagedModelsOnlyMode(import.meta.env)

// Soma 1.4 ships one product-level agent. Internal runtime switching stays in the codebase for
// development and future enterprise builds, but every customer surface presents a single Soma agent.
export const SOMA_SINGLE_AGENT_BUILD = true
