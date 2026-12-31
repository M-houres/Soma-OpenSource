import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { resolveNodeRuntimePaths } from './node-runtime-paths'

describe('resolveNodeRuntimePaths', () => {
  it('uses the packaged desktop host roots instead of the backend installation root', () => {
    expect(
      resolveNodeRuntimePaths({
        applicationPath: '/Applications/Soma.app/Contents/Resources/backend',
        environment: {
          OPEN_SCIENCE_HOST_PACKAGED: '1',
          OPEN_SCIENCE_APPLICATION_PATH: '/Applications/Soma.app/Contents/Resources/app.asar',
          OPEN_SCIENCE_RESOURCES_PATH: '/Applications/Soma.app/Contents/Resources'
        }
      })
    ).toEqual({
      applicationPath: '/Applications/Soma.app/Contents/Resources/app.asar',
      resourcesPath: '/Applications/Soma.app/Contents/Resources'
    })
  })

  it('keeps standalone and development roots local to the backend installation', () => {
    expect(
      resolveNodeRuntimePaths({
        applicationPath: '/opt/soma',
        environment: {
          OPEN_SCIENCE_HOST_PACKAGED: '0',
          OPEN_SCIENCE_APPLICATION_PATH: '/unrelated/app',
          OPEN_SCIENCE_RESOURCES_PATH: '/unrelated/resources'
        }
      })
    ).toEqual({
      applicationPath: '/opt/soma',
      resourcesPath: join('/opt/soma', 'resources')
    })
  })

  it('falls back safely when a packaged host omits a root', () => {
    expect(
      resolveNodeRuntimePaths({
        applicationPath: 'C:\\Soma\\resources\\backend',
        environment: {
          OPEN_SCIENCE_HOST_PACKAGED: '1',
          OPEN_SCIENCE_RESOURCES_PATH: '   '
        }
      })
    ).toEqual({
      applicationPath: 'C:\\Soma\\resources\\backend',
      resourcesPath: 'C:\\Soma\\resources\\backend\\resources'
    })
  })
})
