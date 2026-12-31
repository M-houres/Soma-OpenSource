import type { TFunction } from 'i18next'

import type { ComputeAuthenticationErrorCode } from '@aipoch/compute'

import { decodeRemoteFsError, type RemoteKind } from '../../../../shared/remote-fs'
import { presentOperationError } from '../../lib/user-facing-error'
import { computeRuntimeRecoveryCopy } from './compute-runtime-recovery'

type FileBrowserRemoteError = Readonly<{
  message: string
  detail: string
  remoteKind?: RemoteKind
  authenticationCode?: ComputeAuthenticationErrorCode
}>

type ErrorWithRemoteFsPayload = Error & {
  remoteFsError?: {
    detail: string
    remoteKind: RemoteKind
    authenticationCode?: ComputeAuthenticationErrorCode
  }
}

const remoteKindMessage = (kind: RemoteKind, t: TFunction, fallback: string): string => {
  switch (kind) {
    case 'not_found':
      return t('This item no longer exists. Refresh the folder and try again.')
    case 'not_a_directory':
      return t('This path is not a folder. Choose a folder to open.')
    case 'not_a_file':
      return t('This path is not a file. Choose a file to download.')
    case 'permission':
      return t('You do not have permission for this action. Check the host account and try again.')
    case 'too_large':
      return t('This item is too large for this action.')
    case 'outside_roots':
      return t('Choose a folder inside the allowed host locations.')
    case 'connection':
      return t(
        'Cannot reach this host. Check the host address and network connection, then try again.'
      )
    case 'other':
      return fallback
  }
}

const fileBrowserRemoteError = (
  error: unknown,
  t: TFunction,
  fallback: string
): FileBrowserRemoteError => {
  const candidate =
    typeof error === 'object' && error !== null
      ? (error as Partial<ErrorWithRemoteFsPayload>)
      : undefined
  const message = typeof candidate?.message === 'string' ? candidate.message : ''
  const decoded = candidate?.remoteFsError ?? decodeRemoteFsError(message)
  const authenticationCode = decoded?.authenticationCode
  const detail = decoded?.detail ?? (message || fallback)
  const presented = decoded ? undefined : presentOperationError(detail, fallback)
  return {
    message: authenticationCode
      ? computeRuntimeRecoveryCopy(authenticationCode, t)
      : decoded
        ? remoteKindMessage(decoded.remoteKind, t, fallback)
        : (presented?.message ?? fallback),
    detail: presented?.detail ?? detail,
    remoteKind: decoded?.remoteKind,
    authenticationCode
  }
}

export { fileBrowserRemoteError }
export type { FileBrowserRemoteError }
