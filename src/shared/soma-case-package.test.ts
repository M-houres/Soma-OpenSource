import { describe, expect, it } from 'vitest'

import {
  formatSomaCasePackageIssues,
  parseSomaCaseDataManifest,
  parseSomaCasePackage,
  validateSomaCasePackage,
  type SomaCasePackageParseResult
} from './soma-case-package'

const canonicalCaseYaml = `
schemaVersion: 1
id: geo-example-001
version: 1.0.0
title: 从公开转录组数据寻找疾病候选分子
summary: 使用公开数据完成差异分析、证据评估和可复现交付。
domain: 生物信息学
domainTags: [肿瘤研究]
researchQuestion: 特定疾病中哪些基因表达变化具有可验证的候选价值？
difficulty: intermediate
estimatedMinutes: 180
pricingEligibility: paid-eligible
requiredResources:
  skills:
    - id: literature-review
      required: true
      purpose: 文献筛选与证据摘要
  connectors:
    - id: pubmed
      required: true
  models:
    requiredCapabilities: [tool-use]
    recommended: deepseek
  permissions:
    default: ask
dataManifest:
  manifestPath: data/manifest.yaml
  downloadRequired: true
  totalDownloadBytes: 1048576
  access: public
  rawDataBundled: false
workflow:
  entry: workflow/steps.yaml
  validation: workflow/validation.yaml
  steps:
    - id: fetch-data
      run: data/fetch.py
      outputs: [data/cache]
      successCriteria: [哈希校验通过]
      requiresApproval: false
      skippable: false
      estimatedMinutes: 10
    - id: analysis
      run: code/01_analysis.py
      needs: [fetch-data]
      outputs: [results/table.csv]
      successCriteria: [结果表非空]
      requiresApproval: false
      skippable: false
      estimatedMinutes: 30
validation:
  path: workflow/validation.yaml
  checks:
    - id: analysis
      kind: file-exists
      target: results/table.csv
exports:
  soma: true
  codex: true
  generic: true
compatibility:
  somaMinVersion: 1.0.0
  operatingSystems: [windows]
  runtimes: [python]
`

const snakeCaseCaseYaml = `
schema_version: 1
id: geo-example-002
version: 1.0.0
title: 公开队列差异表达分析
summary: 从公开数据完成差异表达分析与结果核验。
domains: [生物信息学, 肿瘤研究]
research_question: 公开队列中哪些基因在不同分组之间具有稳定差异表达？
difficulty: intermediate
estimated_minutes: 90
pricing_eligibility: paid-eligible
required_resources:
  skills:
    - id: literature-review
      required: true
  connectors:
    - id: pubmed
      required: true
  models:
    required_capabilities: [tool-use]
  permissions:
    default: ask
data:
  manifest: data/manifest.yaml
  download_required: true
  total_download_bytes: 4096
  access: public
workflow:
  entry: workflow/steps.yaml
  validation: workflow/validation.yaml
  steps:
    - id: fetch-data
      run: data/fetch.py
      outputs: [data/cache]
      success_criteria: [文件完整]
      requires_approval: false
      estimated_minutes: 5
validation:
  path: workflow/validation.yaml
  checks:
    - id: fetch-data
      kind: file-exists
      target: results/table.csv
export:
  soma: true
  codex: true
  generic: true
compatibility:
  soma_min_version: 1.0.0
  os: [windows]
  runtimes: [python]
`

const dataManifestYaml = `
schema_version: 1
case_id: geo-example-001
datasets:
  - id: primary
    name: 主数据集
    source:
      name: GEO
      accession: GSE000000
      url: https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=GSE000000
      version: "2026-10-01"
    access: public
    required_credentials: none
    redistribution: not_bundled
    license:
      name: 来源站条款
      url: https://www.ncbi.nlm.nih.gov/geo/
      allows_case_sale: allowed
      user_must_review: true
    files:
      - path: raw/GSE000000_series_matrix.txt.gz
        required: true
        size_bytes: 1024
        sha256: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
        content_verification:
          algorithm: sha256
          canonicalization: soma-json-sorted-keys-v1
          canonical_sha256: bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb
          volatile_json_pointers:
            - /versionHolder
        bundled_path: data/snapshots/gse000000-normalized.json
    fetch:
      script: data/fetch.py
      dataset_arg: primary
      expected_root: data/cache
      resume: true
      verify: sha256_with_content_verification
    checks: [file_exists, sha256_matches, canonical_content_matches, expected_columns]
`

const parsedCase = (source = canonicalCaseYaml) => {
  const result = parseSomaCasePackage(source)
  expect(result.ok).toBe(true)
  if (!result.ok) throw new Error(formatSomaCasePackageIssues(result.issues))
  return result.value
}

const failures = (result: SomaCasePackageParseResult) => {
  expect(result.ok).toBe(false)
  if (result.ok) throw new Error('Expected case package validation to fail.')
  return result.issues
}

describe('soma case package protocol', () => {
  it('parses the canonical camelCase case.yaml and applies safe defaults', () => {
    const value = parsedCase()

    expect(value.id).toBe('geo-example-001')
    expect(value.domain).toBe('生物信息学')
    expect(value.domainTags).toEqual(['肿瘤研究'])
    expect(value.dataManifest.rawDataBundled).toBe(false)
    expect(value.workflow.steps[0]?.needs).toEqual([])
    expect(value.requiredResources.skills[0]).toMatchObject({
      id: 'literature-review',
      required: true
    })
  })

  it('normalizes the documented snake_case fields without changing the public TS shape', () => {
    const value = parsedCase(snakeCaseCaseYaml)

    expect(value.id).toBe('geo-example-002')
    expect(value.domain).toBe('生物信息学')
    expect(value.domainTags).toEqual(['肿瘤研究'])
    expect(value.researchQuestion).toContain('公开队列')
    expect(value.dataManifest).toMatchObject({
      manifestPath: 'data/manifest.yaml',
      downloadRequired: true,
      totalDownloadBytes: 4096,
      rawDataBundled: false
    })
    expect(value.workflow.steps[0]).toMatchObject({
      id: 'fetch-data',
      successCriteria: ['文件完整'],
      estimatedMinutes: 5
    })
    expect(value.compatibility.operatingSystems).toEqual(['windows'])
  })

  it('rejects ambiguous legacy and canonical domain fields instead of dropping tags', () => {
    const issues = failures(
      parseSomaCasePackage(
        snakeCaseCaseYaml.replace(
          'domains: [生物信息学, 肿瘤研究]',
          'domains: [生物信息学, 肿瘤研究]\ndomainTags: [其他标签]'
        )
      )
    )

    expect(issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: '(root)',
          message: expect.stringContaining('domains')
        })
      ])
    )
  })

  it('rejects raw data bundled in case.yaml with a readable path', () => {
    const issues = failures(
      parseSomaCasePackage(
        canonicalCaseYaml.replace('rawDataBundled: false', 'rawDataBundled: true')
      )
    )

    expect(issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: 'dataManifest.rawDataBundled',
          message: expect.stringContaining('Raw data must not be bundled')
        })
      ])
    )
  })

  it('rejects duplicate resource references per resource type', () => {
    const value = parsedCase()
    const issues = failures(
      validateSomaCasePackage({
        ...value,
        requiredResources: {
          ...value.requiredResources,
          skills: [...value.requiredResources.skills, value.requiredResources.skills[0]]
        }
      })
    )

    expect(issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: 'requiredResources.skills.1.id',
          message: expect.stringContaining('Duplicate skill resource reference')
        })
      ])
    )
  })

  it('rejects duplicate step ids and unknown dependencies', () => {
    const value = parsedCase()
    const [fetchStep, analysisStep] = value.workflow.steps
    const issues = failures(
      validateSomaCasePackage({
        ...value,
        workflow: {
          ...value.workflow,
          steps: [
            fetchStep,
            {
              ...analysisStep,
              id: fetchStep.id,
              needs: ['missing-step']
            }
          ]
        }
      })
    )

    expect(issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: 'workflow.steps.1.id',
          message: expect.stringContaining('Duplicate workflow step id')
        }),
        expect.objectContaining({
          path: 'workflow.steps.1.needs.0',
          message: expect.stringContaining('Unknown workflow dependency')
        })
      ])
    )
  })

  it('detects workflow dependency cycles', () => {
    const value = parsedCase()
    const [fetchStep, analysisStep] = value.workflow.steps
    const issues = failures(
      validateSomaCasePackage({
        ...value,
        workflow: {
          ...value.workflow,
          steps: [
            { ...fetchStep, needs: ['analysis'] },
            { ...analysisStep, needs: ['fetch-data'] }
          ]
        }
      })
    )

    expect(issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: 'workflow.steps',
          message: expect.stringMatching(/cycle detected/)
        })
      ])
    )
  })

  it('rejects invalid case ids, versions and unsafe paths', () => {
    const value = parsedCase()
    const issues = failures(
      validateSomaCasePackage({
        ...value,
        id: 'Geo Example',
        version: 'latest',
        dataManifest: {
          ...value.dataManifest,
          manifestPath: '../data/manifest.yaml'
        }
      })
    )

    expect(issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: 'id' }),
        expect.objectContaining({ path: 'version' }),
        expect.objectContaining({
          path: 'dataManifest.manifestPath',
          message: expect.stringContaining('relative POSIX path')
        })
      ])
    )
  })

  it('strictly rejects unknown raw-data fields and malformed YAML', () => {
    const value = parsedCase()
    const issues = failures(validateSomaCasePackage({ ...value, rawDataFiles: ['raw/data.csv'] }))
    expect(issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: '(root)',
          message: expect.stringContaining('rawDataFiles')
        })
      ])
    )

    const malformed = failures(parseSomaCasePackage('id: [geo-example-001'))
    expect(malformed[0]).toMatchObject({ code: 'invalid-yaml', path: '(root)' })
    expect(formatSomaCasePackageIssues(malformed)).toContain('Invalid case.yaml:')
  })
})

describe('soma case data manifest protocol', () => {
  it('parses a documented snake_case data manifest and keeps raw data external', () => {
    const result = parseSomaCaseDataManifest(dataManifestYaml)
    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error(formatSomaCasePackageIssues(result.issues))

    expect(result.value.caseId).toBe('geo-example-001')
    expect(result.value.datasets[0]).toMatchObject({
      id: 'primary',
      access: 'public',
      requiredCredentials: 'none',
      redistribution: 'not-bundled',
      files: [expect.objectContaining({ bundledPath: 'data/snapshots/gse000000-normalized.json' })],
      license: { allowsCaseSale: 'allowed', userMustReview: true },
      checks: ['file-exists', 'sha256-matches', 'canonical-content-matches', 'expected-columns']
    })
    expect(result.value.datasets[0]?.files[0]?.contentVerification).toEqual({
      algorithm: 'sha256',
      canonicalization: 'soma-json-sorted-keys-v1',
      canonicalSha256: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      volatileJsonPointers: ['/versionHolder']
    })
  })

  it('rejects bundled or ambiguous data contracts', () => {
    const bundled = parseSomaCaseDataManifest(
      dataManifestYaml.replace('redistribution: not_bundled', 'redistribution: bundled')
    )
    expect(bundled.ok).toBe(false)
    if (bundled.ok) throw new Error('Expected bundled data to fail.')
    expect(bundled.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'invalid-data-manifest',
          path: 'datasets.0.redistribution',
          message: expect.stringContaining('Raw data must not be redistributed')
        })
      ])
    )

    const duplicateDatasets = parseSomaCaseDataManifest(
      dataManifestYaml.replace('  - id: primary', '  - id: primary\n  - id: primary')
    )
    expect(duplicateDatasets.ok).toBe(false)
  })

  it('accepts derived data provenance only when both fields are present', () => {
    const withProvenance = dataManifestYaml
      .replace(
        '        bundled_path: data/snapshots/gse000000-normalized.json',
        '        bundled_path: data/snapshots/gse000000-normalized.json\n        derived_from: primary\n        derivation: Generated from the locked primary snapshot.'
      )
    const parsed = parseSomaCaseDataManifest(withProvenance)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) throw new Error(formatSomaCasePackageIssues(parsed.issues))
    expect(parsed.value.datasets[0]?.files[0]).toMatchObject({
      derivedFrom: 'primary',
      derivation: 'Generated from the locked primary snapshot.'
    })

    const incomplete = parseSomaCaseDataManifest(
      withProvenance.replace('        derivation: Generated from the locked primary snapshot.\n', '')
    )
    expect(incomplete.ok).toBe(false)
  })
})
