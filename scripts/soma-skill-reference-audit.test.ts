import { describe, expect, it } from 'vitest'

import {
  classifyMissingReferences,
  extractReferencedAssets
} from './lib/soma-skill-reference-audit.mjs'

describe('Soma skill reference audit', () => {
  it('ignores URLs and path segments that belong to another tool or Skill', () => {
    const text = `
      - https://www.statsmodels.org/stable/examples/index.html
      - [source](https://github.com/bids-standard/bids-website/blob/main/data/beps/beps.yml)
      - python /path/ABC-Enhancer-Gene-Prediction/workflow/scripts/predict.py
      - python skills/scientific-schematics/scripts/generate_schematic.py
      - \`scripts/main.py\`
      - \`references/checklist.md\`
      - \`data/input.csv\`
      - \`./data/relative.csv\`
    `

    expect(extractReferencedAssets(text)).toEqual([
      'scripts/main.py',
      'references/checklist.md',
      'data/input.csv',
      'data/relative.csv'
    ])
  })

  it('separates documented placeholder scripts and unbundled data from real missing assets', () => {
    const result = classifyMissingReferences({
      missingReferencedPaths: ['scripts/example.R', 'data/input.csv', 'references/missing.md'],
      sourceText: '命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用后再写入项目。'
    })

    expect(result).toEqual({
      missingReferencedAssets: ['references/missing.md'],
      placeholderScriptPaths: ['scripts/example.R'],
      unbundledDataPaths: ['data/input.csv']
    })
  })

  it('keeps a missing script as a failure when placeholders are not documented', () => {
    const result = classifyMissingReferences({
      missingReferencedPaths: ['scripts/main.py'],
      sourceText: 'Run python scripts/main.py.'
    })

    expect(result).toEqual({
      missingReferencedAssets: ['scripts/main.py'],
      placeholderScriptPaths: [],
      unbundledDataPaths: []
    })
  })
})
