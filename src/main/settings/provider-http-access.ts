import {
  ApplicationCommandError,
  MODEL_HTTP_DESTINATION_NOT_ALLOWED,
  MODEL_HTTP_DESTINATION_NOT_ALLOWED_MESSAGE
} from '../../shared/application-command-contract'
import { providerNetworkDestination } from '../../shared/provider-network-authorization'

export const modelHttpDestinationDenied = (): ApplicationCommandError =>
  new ApplicationCommandError(
    MODEL_HTTP_DESTINATION_NOT_ALLOWED,
    MODEL_HTTP_DESTINATION_NOT_ALLOWED_MESSAGE
  )

export const resolveProviderHttpAccess = async (
  target: Readonly<{
    allowInsecureHttp?: boolean
    isInsecureHttpAllowed?: (url: string) => Promise<boolean>
  }>,
  url: string | URL
): Promise<boolean | undefined> => {
  if (!target.isInsecureHttpAllowed) return target.allowInsecureHttp
  const text = typeof url === 'string' ? url : url.toString()
  const allowed = await target.isInsecureHttpAllowed(text)
  let endpoint: URL
  try {
    endpoint = new URL(text)
  } catch {
    return allowed
  }
  if (
    !allowed &&
    !endpoint.username &&
    !endpoint.password &&
    providerNetworkDestination(endpoint.origin)
  ) {
    throw modelHttpDestinationDenied()
  }
  return allowed
}
