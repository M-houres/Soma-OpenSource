import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

const sourceRoot = resolve(__dirname)
const productionSources = (directory: string): string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) return productionSources(path)
    if (!/\.(?:css|ts|tsx)$/.test(entry.name)) return []
    if (/\.(?:test|spec)\.[^.]+$/.test(entry.name)) return []
    return [path]
  })

describe('renderer typography architecture', () => {
  it('keeps production text at or above the 12px readability floor', () => {
    const violations: string[] = []
    for (const file of productionSources(sourceRoot)) {
      const source = readFileSync(file, 'utf8')
      for (const match of source.matchAll(
        /text-\[(\d+(?:\.\d+)?)px\]|font-size:\s*(\d+(?:\.\d+)?)px|fontSize:\s*['"](\d+(?:\.\d+)?)px['"]/g
      )) {
        if (Number(match[1] ?? match[2] ?? match[3]) >= 12) continue
        const line = source.slice(0, match.index).split('\n').length
        violations.push(`${relative(sourceRoot, file)}:${line} ${match[0]}`)
      }
    }
    expect(violations).toEqual([])
  })
})
