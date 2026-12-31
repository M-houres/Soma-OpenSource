import { describe, expect, it } from 'vitest'

import {
  updateErrorDiagnosticFields,
  updateFailureDiagnosticFields
} from './update-diagnostic-fields'

describe('update diagnostic fields', () => {
  it('keeps a bounded machine-authored error code', () => {
    const error = Object.assign(new Error('private C:/Users/example/installer.exe'), {
      code: 'ERR_UPDATER_CHANNEL_FILE_NOT_FOUND'
    })

    expect(updateErrorDiagnosticFields(error)).toEqual({
      errorCode: 'ERR_UPDATER_CHANNEL_FILE_NOT_FOUND'
    })
    expect(updateFailureDiagnosticFields(error)).toEqual({
      result: 'error',
      errorCode: 'ERR_UPDATER_CHANNEL_FILE_NOT_FOUND'
    })
    expect(
      JSON.stringify(updateFailureDiagnosticFields(error))
    ).not.toContain('private')
  })

  it('drops messages, unsafe codes, and hostile getters', () => {
    expect(updateErrorDiagnosticFields(new Error('private details'))).toEqual({})
    expect(
      updateErrorDiagnosticFields(Object.assign(new Error('private'), { code: 'has spaces/private' }))
    ).toEqual({})

    const hostile = {}
    Object.defineProperty(hostile, 'code', {
      get: () => {
        throw new Error('getter failed')
      }
    })
    expect(updateErrorDiagnosticFields(hostile)).toEqual({})
  })
})
