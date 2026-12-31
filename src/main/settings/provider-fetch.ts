import { isSecureProviderUrl, PROVIDER_TRANSPORT_ERROR } from '../../shared/provider-base-url'

export type ProviderFetchInit = RequestInit & Readonly<{ allowInsecureHttp?: boolean }>

// Enforce this at the sending boundary as well as the form: persisted configurations and every
// provider adapter must obey the same policy before credentials or content reach the network.
export const fetchProviderRequest = async (
  fetchImpl: typeof fetch,
  input: string | URL | Request,
  init?: ProviderFetchInit
): Promise<Response> => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url)
  if (
    !isSecureProviderUrl(url) &&
    !(init?.allowInsecureHttp === true && url.protocol === 'http:')
  ) {
    throw new Error(PROVIDER_TRANSPORT_ERROR)
  }
  // Provider requests carry credentials; never follow redirects to another selected or unselected URL.
  const { allowInsecureHttp: _allowInsecureHttp, ...requestInit } = init ?? {}
  return fetchImpl(input, { ...requestInit, redirect: 'manual' })
}
