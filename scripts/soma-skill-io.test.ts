import { describe, expect, it } from 'vitest'

import {
  classifySomaIoItem,
  formatSomaIoList,
  isCleanSomaIoField,
  readSomaIoField,
  replaceSomaIoField,
  sanitizeSomaIoItems
} from './lib/soma-skill-io.mjs'

describe('classifySomaIoItem', () => {
  it('keeps concrete files, paths, and parameter names', () => {
    expect(classifySomaIoItem('data/calibration_data.qs')).toEqual({
      ok: true,
      value: 'data/calibration_data.qs'
    })
    expect(classifySomaIoItem('claim: the one sentence the figure makes true')).toMatchObject({
      ok: true
    })
    expect(classifySomaIoItem('define.xml')).toEqual({ ok: true, value: 'define.xml' })
    expect(classifySomaIoItem('a bulk expression matrix in CSV or TSV format')).toMatchObject({
      ok: true
    })
  })

  it('normalizes table rows to the file they name', () => {
    expect(classifySomaIoItem('data/calibration_data.qs: QS serialized object').value).toBe(
      'data/calibration_data.qs'
    )
  })

  it.each([
    'File: Description',
    'Key: What',
    'Column: Meaning',
    'Config: Best For',
    'Parameter: Type'
  ])('rejects the table header %s', (item) => {
    expect(classifySomaIoItem(item)).toMatchObject({ ok: false, reason: 'table-header' })
  })

  it.each([
    'User task description',
    'Primary input material',
    'Output preference',
    'Objective or requested deliverable',
    'All required files, identifiers, parameters, or environment variables before execution.'
  ])('rejects the template placeholder %s', (item) => {
    expect(classifySomaIoItem(item)).toMatchObject({ ok: false, reason: 'generic-template' })
  })

  it.each([
    'The input file must contain futime and fustat columns.',
    'If --marker_col is omitted, the input file must contain risk_score.',
    'All predictor columns come from the remaining columns after excluding target_var.'
  ])('rejects the validation rule %s', (item) => {
    expect(classifySomaIoItem(item)).toMatchObject({ ok: false, reason: 'requirement' })
  })

  it.each([
    'Requests to build a Cox-based prognostic nomogram and compute the C-index',
    'Upload a structure with PUT /upload/{filename} (binary body)',
    'Prefer these paths over inline file content.'
  ])('rejects the instruction %s', (item) => {
    expect(classifySomaIoItem(item)).toMatchObject({ ok: false, reason: 'instruction' })
  })

  it('keeps Chinese declarations that begin with an English file name', () => {
    expect(classifySomaIoItem('define.xml')).toMatchObject({ ok: true })
    expect(classifySomaIoItem('校验报告')).toMatchObject({ ok: true })
    expect(classifySomaIoItem('HLA-B58:01 结果')).toMatchObject({ ok: true })
  })

  it('rejects the placeholder marker', () => {
    expect(classifySomaIoItem('not-declared')).toMatchObject({ ok: false, reason: 'placeholder' })
  })
})

describe('sanitizeSomaIoItems', () => {
  it('drops a whole table of column prose', () => {
    const result = sanitizeSomaIoItems([
      'Column: Meaning',
      'TF: Candidate predictor gene, restricted only if a TF list was supplied',
      'target: Gene whose expression was predicted'
    ])
    expect(result.items).toEqual([])
    expect(result.tableContext).toBe(true)
  })

  it('keeps file cells from an output table', () => {
    const result = sanitizeSomaIoItems([
      'File: Format',
      'data/calibration_data.qs: QS serialized object',
      'table/calibration_statistics.xlsx: Excel workbook (.xlsx)'
    ])
    expect(result.items).toEqual(['data/calibration_data.qs', 'table/calibration_statistics.xlsx'])
  })

  it('keeps structured result keys from an output table', () => {
    const result = sanitizeSomaIoItems([
      'Key: What',
      'adata.obsm["X_scVI"]: n_cells × n_latent batch-corrected embedding',
      "layers['velocity']: model-estimated derivative"
    ])
    expect(result.items).toEqual(['adata.obsm["X_scVI"]', "layers['velocity']"])
  })

  it('deduplicates and caps the declaration at six items', () => {
    const result = sanitizeSomaIoItems([
      'a.csv',
      'a.csv',
      'b.csv',
      'c.csv',
      'd.csv',
      'e.csv',
      'f.csv',
      'g.csv'
    ])
    expect(result.items).toEqual(['a.csv', 'b.csv', 'c.csv', 'd.csv', 'e.csv', 'f.csv'])
    expect(result.dropped).toContainEqual({ value: 'g.csv', reason: 'over-limit' })
  })

  it('reports whether a field is clean', () => {
    expect(isCleanSomaIoField(['a.csv', 'b.csv'])).toBe(true)
    expect(isCleanSomaIoField(['File: Description', 'a.csv'])).toBe(false)
  })
})

describe('frontmatter flow lists', () => {
  const frontmatter = [
    'name: scvi-tools',
    'soma:',
    '  phase: analyze',
    '  inputs: ["not-declared"]',
    '  outputs: ["Key: What", "adata.obsm[\\"X_scVI\\"]: n_cells × n_latent embedding", "adata.obs[\\"pred_cell_type\\"]: predicted label"]',
    '  smoke_test: "node scripts/check.mjs"'
  ].join('\n')

  it('reads values that contain escaped quotes and brackets', () => {
    expect(readSomaIoField(frontmatter, 'outputs')).toEqual([
      'Key: What',
      'adata.obsm["X_scVI"]: n_cells × n_latent embedding',
      'adata.obs["pred_cell_type"]: predicted label'
    ])
  })

  it('replaces only the requested line and keeps the rest intact', () => {
    const next = replaceSomaIoField(frontmatter, 'outputs', ['adata.obsm["X_scVI"]'])
    expect(next).toContain('  outputs: ["adata.obsm[\\"X_scVI\\"]"]')
    expect(next).toContain('  inputs: ["not-declared"]')
    expect(next).toContain('  smoke_test: "node scripts/check.mjs"')
    expect(readSomaIoField(next, 'outputs')).toEqual(['adata.obsm["X_scVI"]'])
  })

  it('formats an empty declaration as a YAML flow list', () => {
    expect(formatSomaIoList(['not-declared'])).toBe('["not-declared"]')
  })
})
