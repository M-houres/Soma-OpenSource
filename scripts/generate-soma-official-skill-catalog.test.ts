import { execFileSync } from 'node:child_process'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

const root = path.resolve(import.meta.dirname, '..')
const script = path.join(root, 'scripts/generate-soma-official-skill-catalog.mjs')

describe('Soma official skill catalog generation', () => {
  it('is current with the complete official manifest', () => {
    const output = execFileSync(process.execPath, [script, '--check'], {
      cwd: root,
      encoding: 'utf8'
    })

    expect(output).toContain('Official skill catalog is current')
    expect(output).toMatch(/\d+ skills, 6 domains/)
  })
})
