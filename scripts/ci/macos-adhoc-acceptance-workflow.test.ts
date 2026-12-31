import { readFileSync } from 'node:fs'

import { load } from 'js-yaml'
import { describe, expect, it } from 'vitest'

type Step = {
  if?: string
  name?: string
  run?: string
  uses?: string
  with?: Record<string, unknown>
}

type Job = {
  needs?: string | string[]
  steps?: Step[]
  strategy?: { matrix?: { include?: Array<{ arch: string; artifact: string; os: string }> } }
  uses?: string
  with?: Record<string, unknown>
}

type Workflow = { jobs: Record<string, Job> }

const workflow = load(
  readFileSync('.github/workflows/macos-adhoc-acceptance.yml', 'utf8')
) as Workflow

describe('macOS ad-hoc acceptance workflow', () => {
  it('builds both macOS architectures without signing or publication inputs', () => {
    expect(workflow.jobs.build.uses).toBe('./.github/workflows/build.yml')
    expect(workflow.jobs.build.with).toMatchObject({
      nightly: true,
      mac_only: true,
      skip_verify: true
    })
    expect(workflow.jobs.build.with).not.toHaveProperty('sign_windows')
  })

  it('accepts both native artifacts and always preserves evidence', () => {
    const accept = workflow.jobs.accept
    expect(accept.needs).toBe('build')
    expect(accept.strategy?.matrix?.include).toEqual([
      { arch: 'arm64', os: 'macos-26', artifact: 'macos-arm64' },
      { arch: 'x64', os: 'macos-26-intel', artifact: 'macos-x64' }
    ])
    expect(
      accept.steps?.some(
        (step) => step.name === 'Setup Node' && step.uses?.startsWith('actions/setup-node@')
      )
    ).toBe(true)
    const download = accept.steps?.find((step) => step.name === 'Download macOS candidate')
    expect(download?.with).toMatchObject({ name: '${{ matrix.artifact }}' })
    const run = accept.steps?.find(
      (step) => step.name === 'Install and accept the ad-hoc candidate'
    )
    expect(run?.run).toContain('scripts/ci/macos-adhoc-acceptance.sh')
    expect(run?.run).toContain('--artifact-dir')
    expect(run?.run).toContain('--expect-version')
    const upload = accept.steps?.find((step) => step.name === 'Upload acceptance evidence')
    expect(upload?.if).toBe('always()')
    expect(upload?.with).toMatchObject({ name: 'macos-adhoc-evidence-${{ matrix.arch }}' })
  })
})
