import { describe, expect, it } from 'vitest'

import {
  assertNotebookReportNumbersTraceable,
  notebookRunEvidenceTexts,
  shouldVerifyNotebookReport,
  verifyNotebookReportNumbers
} from './notebook-report-verification'
import type { NotebookRunRecord } from '../../shared/notebook'

const EVIDENCE = [
  [
    'n=9',
    'before 141.111111 ± 6.050712 | after 135.666667 ± 4.949747',
    'diff -5.444444 ± 1.509231 range [-8,-4] reduced=9/9',
    'Shapiro diff W=0.840724 p=0.058835',
    'paired t(8)=-10.822290 p=4.691425e-06',
    'mean diff -5.444444 95%CI [-6.604542,-4.284347]',
    'Cohen dz=-3.607430 95%CI [-4.376098,-2.838762]',
    'Wilcoxon exact stat=0.0 p=0.003906 rank-biserial=-1.0',
    'LOO max p=2.968935e-05; drop most extreme p=7.844205e-06'
  ].join('\n')
]

describe('Notebook report numeric verification', () => {
  it('accepts correctly rounded decimal and scientific-notation results', () => {
    const report = [
      '# 分析报告',
      '',
      '9 名受试者，治疗前 141.11 ± 6.05，治疗后 135.67 ± 4.95。',
      '平均下降 -5.44（95% CI 4.28–6.60），9/9 全部下降。',
      '配对 t(8) = -10.82，p = 4.7 × 10⁻⁶；Wilcoxon p = 0.0039。',
      'Cohen dz = -3.61（95% CI -4.38 ~ -2.84）。'
    ].join('\n')

    expect(verifyNotebookReportNumbers(report, EVIDENCE).mismatches).toEqual([])
  })

  it('rejects a plausible but untraceable copied p value', () => {
    const report = '主要结果：配对 t(8) = -10.82，p = 5.1 × 10⁻⁶。'
    const result = verifyNotebookReportNumbers(report, EVIDENCE)

    expect(result.mismatches).toHaveLength(1)
    expect(result.mismatches[0]).toMatchObject({ raw: '5.1 × 10⁻⁶' })
    expect(() => assertNotebookReportNumbersTraceable(report, EVIDENCE)).toThrow(
      /cannot be traced to the executed Notebook output/u
    )
  })

  it('checks labeled integer sample facts and fractions', () => {
    expect(
      verifyNotebookReportNumbers('结果：n = 8，8/9 改善。', EVIDENCE).mismatches
    ).toHaveLength(2)

    const signEvidence = ['n=9\nall negative: True n neg: 9']
    expect(
      verifyNotebookReportNumbers('结果：n = 9，9/9 全部下降。', signEvidence).mismatches
    ).toEqual([])
    expect(
      verifyNotebookReportNumbers('结果：n = 9，8/9 全部下降。', signEvidence).mismatches
    ).toHaveLength(1)
  })

  it('ignores formulas, thresholds, dates, versions, headings, and fenced code', () => {
    const report = [
      '# 1. Methods',
      '',
      '- 统计显著性水平 α = 0.05；p < 0.01 视为显著。',
      '- 两个检验 p 都远小于 0.05。',
      '- 分析日期 2026-11-06，报告版本 v1.2.0。',
      '- 环境：Python 3.10；SciPy 1.15.3。',
      '- Wilcoxon 精确法的最小可能值是 2/2⁹。',
      '',
      '```python',
      'p = 9.9e-99',
      '```',
      '',
      '结果：p = 0.0588。'
    ].join('\n')

    expect(verifyNotebookReportNumbers(report, EVIDENCE).mismatches).toEqual([])
  })

  it('matches directional magnitudes against signed results and ignores checklist examples', () => {
    const report = [
      '结果：血压平均下降 5.44 mmHg（95% CI 4.28–6.60）。',
      '结果：mean reduction 5.44 mmHg (95% CI 4.28–6.60).',
      '- [ ] 有无录入错误（如 132/128 是否应为 13.2/12.8 等）。'
    ].join('\n')

    expect(verifyNotebookReportNumbers(report, EVIDENCE).mismatches).toEqual([])
  })

  it('extracts stdout and display text but never the Notebook source script', () => {
    const run = {
      script: 'print("p=9.9e-99")',
      text: { stdout: 'p=4.691e-06', stderr: '', traceback: '', plain: [] },
      outputs: [
        { type: 'stream', name: 'stdout', text: 'p=4.691e-06' },
        { type: 'display', data: { 'text/plain': 'mean=5.44' } }
      ]
    } as unknown as NotebookRunRecord

    expect(notebookRunEvidenceTexts([run])).toEqual(['p=4.691e-06', 'p=4.691e-06', 'mean=5.44'])
  })

  it('limits verification to Notebook-produced Markdown and text reports', () => {
    const base = {
      notebookSessionId: 'session-1',
      producerRunId: 'notebook-run-1'
    }

    expect(shouldVerifyNotebookReport({ ...base, filename: 'report.md' })).toBe(true)
    expect(
      shouldVerifyNotebookReport({ ...base, filename: 'report', contentType: 'text/markdown' })
    ).toBe(true)
    expect(shouldVerifyNotebookReport({ ...base, filename: 'figure.png' })).toBe(false)
    expect(shouldVerifyNotebookReport({ filename: 'report.md' })).toBe(false)
  })
})
