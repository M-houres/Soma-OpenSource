import { describe, expect, it } from 'vitest'

import {
  projectSomaSkillDocumentForDisplay,
  sanitizeSomaProductText,
  sanitizeSomaSkillDocument
} from './soma-brand-copy'

describe('Soma brand copy', () => {
  it('renames legacy product and owner brands but preserves the OSF proper name', () => {
    expect(
      sanitizeSomaProductText('Open-Science uses AIPOCH. Open Science Framework remains OSF.')
    ).toBe('Soma uses Soma. Open Science Framework remains OSF.')
  })

  it('removes the legacy cloud brand from product copy without rewriting identifiers', () => {
    expect(sanitizeSomaProductText('codar-genomics-skill is a COdar workflow.')).toBe(
      'Soma-genomics-skill is a Soma workflow.'
    )
  })

  it('keeps Skill identity fields while rewriting legacy branding in the body', () => {
    const source = [
      '---',
      'name: codar-single-cell-virtual-cell-skill-34489bc511b1',
      'id: codar-legacy-id',
      'description: A COdar single-cell workflow.',
      '---',
      '',
      'COdar runs this workflow.'
    ].join('\n')

    const projected = sanitizeSomaSkillDocument(source)

    expect(projected).toContain('name: codar-single-cell-virtual-cell-skill-34489bc511b1')
    expect(projected).toContain('id: codar-legacy-id')
    expect(projected).toContain('description: A Soma single-cell workflow.')
    expect(projected).toContain('Soma runs this workflow.')
  })

  it('removes legacy Skill attribution while preserving compatibility paths and API names', () => {
    const source = [
      '---',
      'name: example',
      'author: AIPOCH',
      '---',
      '> **Source**: [https://github.com/aipoch/medical-research-skills](https://github.com/aipoch/medical-research-skills)',
      '',
      'Run Open-Science from ~/.open-science/environments and use ANTHROPIC_API_KEY with the anthropic client.',
      'Claude Code can invoke this Skill.'
    ].join('\n')

    const projected = sanitizeSomaSkillDocument(source)

    expect(projected).not.toContain('author: AIPOCH')
    expect(projected).not.toContain('github.com/aipoch')
    expect(projected).not.toContain('Open-Science')
    expect(projected).not.toContain('Claude Code')
    expect(projected).toContain('~/.open-science/environments')
    expect(projected).toContain('ANTHROPIC_API_KEY')
    expect(projected).toContain('anthropic client')
  })

  it('presents package-relative Skill links without exposing blocked URLs', () => {
    const source = [
      'Read [references/input-contract.md](references/input-contract.md).',
      'Then open [PubMed](https://pubmed.ncbi.nlm.nih.gov/).',
      '![diagram](assets/diagram.png)'
    ].join('\n')

    expect(projectSomaSkillDocumentForDisplay(source)).toBe(
      [
        'Read `references/input-contract.md`.',
        'Then open [PubMed](https://pubmed.ncbi.nlm.nih.gov/).',
        '![diagram](assets/diagram.png)'
      ].join('\n')
    )
  })

  it('projects the legacy Python variable to the Soma name only in the display copy', () => {
    const source = 'Use $CODAR_PYTHON or CODAR_PYTHON for the runtime. Keep CODAR_CONFIG.'
    expect(projectSomaSkillDocumentForDisplay(source)).toBe(
      'Use $SOMA_PYTHON or SOMA_PYTHON for the runtime. Keep SOMA_CONFIG.'
    )
    expect(sanitizeSomaSkillDocument(source)).toBe(source)
  })
})
