import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { FAILSAFE_SCHEMA, load as loadYaml } from 'js-yaml'
import { describe, expect, it } from 'vitest'

const skillsRoot = join(process.cwd(), 'resources', 'skills')

describe('bundled Skill metadata', () => {
  it('keeps every manifest Skill loadable by the projection materializer', async () => {
    const manifest = JSON.parse(await readFile(join(skillsRoot, 'manifest.json'), 'utf8')) as {
      skills: Array<{ id: string }>
    }
    const invalid: Array<{ id: string; reason: string }> = []

    for (const { id } of manifest.skills) {
      const document = await readFile(join(skillsRoot, id, 'SKILL.md'), 'utf8')
      const match = /^---\n([\s\S]*?)\n---\n?/.exec(document.replace(/\r\n?/g, '\n'))
      if (!match) continue
      try {
        loadYaml(match[1], { schema: FAILSAFE_SCHEMA })
      } catch (error) {
        invalid.push({
          id,
          reason: error instanceof Error ? error.message.split('\n')[0]! : String(error)
        })
      }
    }

    expect(invalid).toEqual([])
  })
})
