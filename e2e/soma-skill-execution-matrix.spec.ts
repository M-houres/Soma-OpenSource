import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { expect } from '@playwright/test'
import type { Page } from 'playwright'

import type { PersistedChatSession } from '../src/shared/session-persistence'
import { isSomaQuarantinedSkill } from '../src/shared/soma-skill-quarantine'
import { test } from './fixtures/electron-app'
import {
  configureLiveNotebook,
  notebookPythonBin,
  notebookPythonReady
} from './fixtures/live-deepseek'
import { createProjectViaUi } from './fixtures/project'

type SkillMatrixCase = {
  id: string
  inputFiles: ReadonlyArray<{ name: string; content: string }>
  args: readonly string[]
  outputFile?: string
  expectedStdout: readonly string[]
  expectedOutput: readonly string[]
}

const MATRIX_PROMPT = 'Run the Soma Skill execution matrix.'
const MEASUREMENTS = '10\n12\n11\n13\n12\n11\n100\n12\n11\n13\n'
const TABLE_1_CSV = [
  'age,sex,group,value',
  '52,F,A,3',
  '61,M,B,5',
  '48,F,A,4',
  '67,M,B,7',
  '55,F,A,6',
  '63,M,B,8',
  ''
].join('\n')
const MOTIF_SEQUENCES = ['ACGT', 'ACCT', 'AGGT', 'ACGA', ''].join('\n')
const COI_PUBLICATIONS = [
  'author,reviewer,paper_id',
  'Smith,Brown,P100',
  'Smith,Wilson,P100',
  'Jones,Wilson,P100',
  'Lee,Davis,P200',
  ''
].join('\n')
const MEDICATION_PRE_JSON =
  JSON.stringify(
    {
      patient_id: 'P1',
      patient_name: 'Matrix Patient',
      admission_date: '2026-10-01',
      medications: [
        {
          drug_name: 'Metformin Tablets',
          generic_name: 'Metformin',
          dosage: '500mg',
          frequency: 'twice daily',
          route: 'oral',
          indication: 'type 2 diabetes'
        },
        {
          drug_name: 'Aspirin',
          generic_name: 'Aspirin',
          dosage: '100mg',
          frequency: 'daily',
          route: 'oral',
          indication: 'secondary prevention'
        },
        {
          drug_name: 'Atorvastatin',
          generic_name: 'Atorvastatin',
          dosage: '20mg',
          frequency: 'nightly',
          route: 'oral',
          indication: 'hyperlipidemia'
        }
      ]
    },
    null,
    2
  ) + '\n'
const MEDICATION_ORDERS_JSON =
  JSON.stringify(
    {
      medications: [
        {
          drug_name: 'Metformin',
          generic_name: 'Metformin',
          dosage: '500mg',
          frequency: 'bid',
          route: 'po',
          indication: 'diabetes'
        },
        {
          drug_name: 'Lipitor',
          generic_name: 'Atorvastatin',
          dosage: '20mg',
          frequency: 'qn',
          route: 'po',
          indication: 'hyperlipidemia'
        }
      ]
    },
    null,
    2
  ) + '\n'
const SYSTEMATIC_CRITERIA = [
  'study_type:',
  '  include:',
  '    - "randomized controlled trial"',
  '  exclude:',
  '    - "case report"',
  'population:',
  '  include_keywords:',
  '    - "adults"',
  '  exclude_keywords:',
  '    - "children"',
  'intervention:',
  '  required:',
  '    - "metformin"',
  'year_range:',
  '  min: 2010',
  '  max: 2024',
  'confidence_threshold: 0.5',
  'min_abstract_length: 20',
  ''
].join('\n')
const SYSTEMATIC_REFERENCES = [
  'title,abstract,authors,year,doi,pmid',
  '"Randomized controlled trial of metformin in adults with type 2 diabetes","Background: This randomized controlled trial enrolled adults with type 2 diabetes. Methods: Participants received metformin treatment. Results: HbA1c improved significantly. Conclusions: Metformin therapy was effective.","Smith J; Jones A",2023,10.1000/w5a,38000001',
  '"Case report of metformin intolerance in adults","This case report describes an adult with intolerance to metformin treatment.","Brown K",2022,10.1000/w5b,38000002',
  '"Randomized controlled trial of metformin in children","This randomized controlled trial enrolled children receiving metformin treatment.","Lee S",2021,10.1000/w5c,38000003',
  ''
].join('\n')
const INVENTORY_PREDICTION_JSON =
  JSON.stringify(
    {
      settings: {
        default_safety_days: 7,
        default_lead_time_days: 3,
        prediction_lookback_days: 30
      },
      reagents: [
        {
          name: 'Glucose',
          current_stock: 60,
          unit: 'ml',
          safety_stock: 20,
          safety_days: 7,
          lead_time_days: 3,
          usage_history: [
            { date: '2026-10-19', amount: 20, experiment: 'EXP-1' },
            { date: '2026-10-20', amount: 20, experiment: 'EXP-2' }
          ],
          daily_consumption_rate: 0,
          predicted_depletion_date: null,
          last_updated: '2026-10-20T00:00:00'
        }
      ]
    },
    null,
    2
  ) + '\n'

const SKILL_MATRIX: readonly SkillMatrixCase[] = [
  {
    id: 'date-calculator',
    inputFiles: [],
    args: ['--type', 'followup', '--date', '2026-10-01', '--weeks', '4', '--window-days', '7'],
    expectedStdout: ['"window_start": "2026-10-29"', '"window_end": "2026-11-05"'],
    expectedOutput: []
  },
  {
    id: 'ebm-calculator',
    inputFiles: [],
    args: ['--tp', '90', '--fn', '10', '--tn', '80', '--fp', '20', '--prevalence', '0.1'],
    expectedStdout: ['"sensitivity": 0.9', '"specificity": 0.8', '"accuracy": 0.85'],
    expectedOutput: []
  },
  {
    id: 'acronym-unpacker',
    inputFiles: [],
    args: ['PID', '--context', 'gynecology'],
    expectedStdout: ['Pelvic Inflammatory Disease', 'Confidence: 90.0%'],
    expectedOutput: []
  },
  {
    id: 'outlier-detection-handler',
    inputFiles: [{ name: 'measurements.txt', content: MEASUREMENTS }],
    args: ['--data', 'measurements.txt', '--method', 'iqr'],
    expectedStdout: ['Data points: 10', 'Outliers detected: 1', 'Index 6: 100.0'],
    expectedOutput: []
  },
  {
    id: 'table-1-generator-advanced',
    inputFiles: [{ name: 'table-1-input.csv', content: TABLE_1_CSV }],
    args: ['--data', 'table-1-input.csv', '--group', 'group', '--output', 'table-1-output.csv'],
    outputFile: 'table-1-output.csv',
    expectedStdout: ['TABLE 1: BASELINE CHARACTERISTICS', 'age (Continuous)', 't-test p=0.011'],
    expectedOutput: ['age,Continuous,t-test p=0.011', 'value,Continuous,t-test p=0.135']
  },
  {
    id: 'variant-pathogenicity-predictor',
    inputFiles: [],
    args: ['--revel', '0.85', '--cadd', '25', '--polyphen', '0.92'],
    expectedStdout: ['Composite Score: 0.866', 'Classification: Likely Pathogenic'],
    expectedOutput: []
  },
  {
    id: 'preclinical-pkpd-analyst',
    inputFiles: [],
    args: ['--demo'],
    expectedStdout: ['PK PARAMETERS', 'Cmax:        8.50', 'AUC(0-t):    61.57'],
    expectedOutput: []
  },
  {
    id: 'motif-logo-generator',
    inputFiles: [{ name: 'motif-sequences.txt', content: MOTIF_SEQUENCES }],
    args: ['--sequences', 'motif-sequences.txt', '--format', 'ascii'],
    expectedStdout: ['Position:  1  2  3  4', 'A'],
    expectedOutput: []
  },
  {
    id: 'biomedical-search-strategy-builder',
    inputFiles: [],
    args: [
      'pico',
      '-p',
      'hypertension',
      '-i',
      'ACE inhibitors',
      '-c',
      'placebo',
      '-o',
      'blood pressure',
      '-s',
      'therapy',
      '--format',
      'query'
    ],
    expectedStdout: [
      '"Hypertension"[MeSH Terms]',
      'ACE inhibitors',
      'randomized controlled trial[Publication Type]'
    ],
    expectedOutput: []
  },
  {
    id: 'clinic-sample-size',
    inputFiles: [],
    args: [
      '--output_dir',
      'sample-output',
      'prognosis',
      'ttest',
      '--mean1',
      '0',
      '--mean2',
      '0.5',
      '--S1',
      '1',
      '--S2',
      '1',
      '--dropout',
      '0.1'
    ],
    expectedStdout: ['"status": "success"', '"n_per_group_base": 63', '"true_n": 140'],
    expectedOutput: []
  },
  {
    id: 'medical-unit-converter',
    inputFiles: [],
    args: ['--analyte', 'glucose', '--value', '100', '--from-unit', 'mg/dL', '--to-unit', 'mmol/L'],
    expectedStdout: ['"output_value": 5.5494', '"output_unit": "mmol/L"'],
    expectedOutput: []
  },
  {
    id: 'adaptive-trial-simulator',
    inputFiles: [],
    args: [
      '--design',
      'group_sequential',
      '--n-simulations',
      '40',
      '--sample-size',
      '30',
      '--effect-size',
      '0.5',
      '--interim-looks',
      '2',
      '--output',
      'trial.json'
    ],
    outputFile: 'trial.json',
    expectedStdout: ['Simulation Summary', 'Design Type: group_sequential', 'Power:'],
    expectedOutput: ['"design_type": "group_sequential"', '"n_simulations": 40']
  },
  {
    id: 'medication-reconciliation',
    inputFiles: [
      { name: 'pre-admission.json', content: MEDICATION_PRE_JSON },
      { name: 'inpatient-orders.json', content: MEDICATION_ORDERS_JSON }
    ],
    args: ['-p', 'pre-admission.json', '-i', 'inpatient-orders.json', '-o', 'reconciliation.json'],
    outputFile: 'reconciliation.json',
    expectedStdout: ['Pre-admission medications: 3', 'Possibly missing:       1'],
    expectedOutput: ['"pre_admission_count": 3', '"discontinued_count": 1', '"duplicate_count": 2']
  },
  {
    id: 'translational-gap-analyzer',
    inputFiles: [],
    args: [
      '--model',
      'mouse',
      '--disease',
      'diabetes',
      '--focus',
      'metabolism,immune',
      '--format',
      'json'
    ],
    expectedStdout: ['"model": "mouse"', '"disease": "diabetes"', '"risk_level": "HIGH"'],
    expectedOutput: []
  },
  {
    id: 'systematic-review-screener',
    inputFiles: [
      { name: 'w5-criteria.yaml', content: SYSTEMATIC_CRITERIA },
      { name: 'w5-references.csv', content: SYSTEMATIC_REFERENCES }
    ],
    args: [
      '--input',
      'w5-references.csv',
      '--criteria',
      'w5-criteria.yaml',
      '--output',
      'screening-output',
      '--format',
      'json',
      '--prisma'
    ],
    outputFile: 'screening-output/screening_log.json',
    expectedStdout: ['Screening complete. 3 records processed.', 'Included:'],
    expectedOutput: ['"total_records": 3', '"included": 1', '"excluded": 2']
  },
  {
    id: 'conflict-of-interest-checker',
    inputFiles: [{ name: 'coi-publications.csv', content: COI_PUBLICATIONS }],
    args: [
      '--authors',
      'Smith, Jones, Lee',
      '--reviewers',
      'Brown, Wilson, Davis',
      '--publications',
      'coi-publications.csv'
    ],
    expectedStdout: ['Found 5 potential conflict(s):', 'COAUTHORSHIP CONFLICT', 'Reviewer: Brown'],
    expectedOutput: []
  },
  {
    id: 'chemical-storage-sorter',
    inputFiles: [],
    args: ['--chemicals', 'HCl,NaOH,ethanol,H2O2,PBS'],
    expectedStdout: ['CHEMICAL STORAGE PLAN', 'ACIDS STORAGE', 'HCl'],
    expectedOutput: []
  },
  {
    id: 'lab-inventory-predictor',
    inputFiles: [{ name: 'inventory.json', content: INVENTORY_PREDICTION_JSON }],
    args: ['--data-path', './inventory.json', '--action', 'predict', '--name', 'Glucose', '--json'],
    expectedStdout: [
      '"reagent": "Glucose"',
      '"daily_consumption_rate": "20.00 ml/day"',
      '"days_remaining"'
    ],
    expectedOutput: []
  }
]

const UNAVAILABLE_SKILL_MATRIX_IDS = new Set([
  'medical-unit-converter',
  'translational-gap-analyzer',
  'conflict-of-interest-checker',
  'lab-inventory-predictor'
])

const EXECUTABLE_SKILL_MATRIX = SKILL_MATRIX.filter(
  (skillCase) =>
    !isSomaQuarantinedSkill(skillCase.id) && !UNAVAILABLE_SKILL_MATRIX_IDS.has(skillCase.id)
)

const sha256 = (content: string | Buffer): string =>
  createHash('sha256').update(content).digest('hex')

const resolveImportedPackage = async (
  importedRoot: string,
  skillName: string,
  directoryName: string | null | undefined
): Promise<string> => {
  if (directoryName) {
    const candidate = join(importedRoot, directoryName)
    if (existsSync(join(candidate, 'SKILL.md'))) return candidate
  }
  for (const entry of await readdir(importedRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const candidate = join(importedRoot, entry.name)
    const skillPath = join(candidate, 'SKILL.md')
    if (!existsSync(skillPath)) continue
    const body = await readFile(skillPath, 'utf8')
    const declaredName = body.match(/^name:\s*(.+)$/mu)?.[1]?.trim()
    if (declaredName === skillName) return candidate
  }
  throw new Error(`Installed Skill package not found: ${skillName}`)
}

const resolveInstalledPackage = async (
  importedRoot: string,
  skillName: string,
  directoryName: string | null | undefined,
  source: string
): Promise<string> => {
  if (source === 'featured') {
    const bundled = join(process.cwd(), 'resources', 'skills', skillName)
    if (existsSync(join(bundled, 'SKILL.md'))) return bundled
  }
  return resolveImportedPackage(importedRoot, skillName, directoryName)
}

const createSomaProject = async (page: Page, name: string): Promise<string> => {
  const before = await page.evaluate(async () =>
    (await window.api.projects.list()).map((project) => project.id)
  )
  await createProjectViaUi(page, name)
  await expect(
    page.getByRole('heading', { name: `New research ${name}`, exact: true })
  ).toBeVisible()
  let projectedId: string | undefined
  await expect
    .poll(async () => {
      projectedId = await page.evaluate(
        async (existing) =>
          (await window.api.projects.list()).find((project) => !existing.includes(project.id))?.id,
        before
      )
      return projectedId
    })
    .toEqual(expect.any(String))
  return projectedId!
}

const readSession = (page: Page, projectId: string): Promise<PersistedChatSession | undefined> =>
  page.evaluate(
    async (id) =>
      (await window.api.sessions.loadAll()).sessions.find((session) => session.projectId === id),
    projectId
  )

test('Soma executes bundled and Marketplace Skills through bound Notebook tools', async ({
  app
}, testInfo) => {
  test.skip(!notebookPythonReady, 'Requires SOMA_E2E_PYTHON_BIN with numpy, scipy, and pandas.')
  if (!notebookPythonReady || !notebookPythonBin) {
    throw new Error('SOMA_E2E_PYTHON_BIN is missing or does not exist.')
  }
  test.setTimeout(1_800_000)
  console.log(`SOMA_SKILL_MATRIX_UNAVAILABLE=${[...UNAVAILABLE_SKILL_MATRIX_IDS].join(',')}`)

  let page = await app.completeOnboarding()
  page = await app.configureFakeAgent()
  await configureLiveNotebook(page, notebookPythonBin)
  await page.evaluate(() => window.api.settings.setDefaultPermissionProfile({ profile: 'auto' }))
  const projectName = `Skill execution matrix ${new Date().toISOString()}`
  const projectId = await createSomaProject(page, projectName)
  const storageRoot = app.getStorageRoot()

  const installed = await page.evaluate(
    async (skillIds) => {
      const beforeInstall = await window.api.settings.listSkills()
      let catalog = await window.api.settings.listSkillMarketplace({ forceRefresh: true })
      for (
        let attempt = 0;
        !catalog.ok && catalog.error === 'revocation-unavailable' && attempt < 2;
        attempt += 1
      ) {
        await new Promise((resolve) => setTimeout(resolve, 1_500))
        catalog = await window.api.settings.listSkillMarketplace({ forceRefresh: true })
      }
      if (!catalog.ok) throw new Error(`Marketplace unavailable: ${catalog.error}`)
      const versions = new Map<string, string>()
      const installs: Array<{
        id: string
        status: string
        version: string | null
        conflict?: 'local-name'
      }> = []
      for (const id of skillIds) {
        const existing = beforeInstall.find(
          (candidate) => candidate.name === id && candidate.available !== false
        )
        if (existing) {
          installs.push({ id, status: 'already-present', version: null })
          continue
        }
        const entry = catalog.value.entries.find((candidate) => candidate.id === id)
        if (!entry) throw new Error(`Marketplace Skill not found: ${id}`)
        const result = await window.api.settings.installSkillMarketplace({
          id,
          snapshotId: catalog.value.snapshotId,
          expectedVersion: null
        })
        if (!result.ok) {
          if (result.error === 'conflict') {
            const current = await window.api.settings.listSkills()
            if (
              current.some((candidate) => candidate.name === id && candidate.available !== false)
            ) {
              installs.push({
                id,
                status: 'already-present',
                version: null,
                conflict: 'local-name'
              })
              continue
            }
          }
          throw new Error(`Marketplace install failed for ${id}: ${result.error}`)
        }
        versions.set(id, entry.version)
        installs.push({ id, status: result.value.status, version: entry.version })
      }
      const skills = await window.api.settings.listSkills()
      return skillIds.map((id) => {
        const skill = skills.find((candidate) => candidate.name === id)
        if (!skill) throw new Error(`Installed Skill was not listed: ${id}`)
        return {
          id,
          localId: skill.id,
          directoryName: skill.directoryName ?? null,
          enabled: skill.enabled,
          source: skill.source,
          version: versions.get(id) ?? null,
          install: installs.find((candidate) => candidate.id === id) ?? null
        }
      })
    },
    EXECUTABLE_SKILL_MATRIX.map((skillCase) => skillCase.id)
  )
  expect(installed).toHaveLength(EXECUTABLE_SKILL_MATRIX.length)

  const importedRoot = join(storageRoot, 'skills', 'imported')
  const packages = new Map<
    string,
    {
      packageDirectory: string
      skillDocumentSha256: string
      scriptSha256: string
      scriptBytes: number
    }
  >()
  const jobs: Array<Record<string, unknown>> = []
  for (const skillCase of EXECUTABLE_SKILL_MATRIX) {
    const skill = installed.find((candidate) => candidate.id === skillCase.id)
    expect(skill, `Missing installation metadata for ${skillCase.id}`).toBeDefined()
    if (!skill) throw new Error(`Missing installation metadata for ${skillCase.id}`)

    await page.evaluate(({ id, enabled }) => window.api.settings.setSkillEnabled({ id, enabled }), {
      id: skill.localId,
      enabled: true
    })

    const packageDirectory = await resolveInstalledPackage(
      importedRoot,
      skillCase.id,
      skill.directoryName,
      skill.source
    )
    const skillDocument = await readFile(join(packageDirectory, 'SKILL.md'), 'utf8')
    const scriptPath = join(packageDirectory, 'scripts', 'main.py')
    const script = await readFile(scriptPath)
    const scriptStat = await stat(scriptPath)
    packages.set(skillCase.id, {
      packageDirectory,
      skillDocumentSha256: sha256(skillDocument),
      scriptSha256: sha256(script),
      scriptBytes: scriptStat.size
    })
    jobs.push({
      id: skillCase.id,
      scriptPath,
      args: skillCase.args,
      inputFiles: skillCase.inputFiles
    })
  }

  const prompt = [
    MATRIX_PROMPT,
    'SOMA_SKILL_MATRIX_JSON_BEGIN',
    JSON.stringify({ pythonPath: notebookPythonBin, jobs }),
    'SOMA_SKILL_MATRIX_JSON_END'
  ].join('\n')
  const editor = page.getByRole('textbox', { name: 'Ask anything' })
  await editor.click()
  await page.keyboard.press('Control+End')
  await page.keyboard.insertText(prompt)
  await page.getByRole('button', { name: 'Send message', exact: true }).click()

  const reply = page.getByText(/Skill execution matrix complete\.|E2E fixture failure:/u).first()
  const approve = async (): Promise<void> => {
    const primary = page.locator('[data-testid="allow-primary"]:visible:not([disabled])').first()
    if ((await primary.count()) > 0) {
      await primary.click().catch(() => undefined)
      return
    }
    for (const name of ['Allow once', 'Allow', '允许一次', '允许']) {
      const button = page.getByRole('button', { name, exact: true }).first()
      if ((await button.count()) > 0 && (await button.isVisible())) {
        await button.click().catch(() => undefined)
        return
      }
    }
  }
  const deadline = Date.now() + 300_000
  while (Date.now() < deadline) {
    if (await reply.isVisible().catch(() => false)) break
    await approve()
    await page.waitForTimeout(500)
  }
  await expect(reply).toBeVisible({ timeout: 30_000 })
  await expect(reply).toContainText('Skill execution matrix complete.')
  await expect
    .poll(async () => (await readSession(page, projectId))?.status, { timeout: 30_000 })
    .toBe('idle')
  const session = await readSession(page, projectId)
  if (!session) throw new Error('The Skill matrix Session was not persisted.')
  expect(session.error).toBeUndefined()
  expect(session.messages.filter((message) => message.role === 'user')).toHaveLength(1)
  expect(session.messages.filter((message) => message.role === 'agent')).toHaveLength(1)

  const providerPrompts = await app.readFakeAgentPrompts()
  expect(
    providerPrompts.filter((entry) => entry.prompt.includes('SOMA_SKILL_MATRIX_JSON_BEGIN'))
  ).toHaveLength(1)

  const runs = await app.readNotebookFixtureRuns(projectId, session.id)
  const matrixRuns = runs.filter(
    (run) => run.kernelKind === 'python' && run.script.includes('# SOMA_SKILL_MATRIX_JOB:')
  )
  expect(matrixRuns).toHaveLength(EXECUTABLE_SKILL_MATRIX.length)

  const results: Array<Record<string, unknown>> = []
  for (const skillCase of EXECUTABLE_SKILL_MATRIX) {
    const skill = installed.find((candidate) => candidate.id === skillCase.id)
    const packageInfo = packages.get(skillCase.id)
    if (!skill || !packageInfo) {
      throw new Error(`Missing installed package evidence for ${skillCase.id}`)
    }
    const marker = `# SOMA_SKILL_MATRIX_JOB:${skillCase.id}`
    const run = matrixRuns.find((candidate) => candidate.script.includes(marker))
    expect(run, `${skillCase.id} produced no product Notebook Run`).toBeDefined()
    if (!run) throw new Error(`${skillCase.id} produced no product Notebook Run`)
    expect(run.status, `${skillCase.id} Notebook run did not complete`).toBe('completed')
    expect(run.kernelDispatched, `${skillCase.id} never reached the Notebook kernel`).toBe(true)
    expect(run.truncated, `${skillCase.id} Notebook output was truncated`).not.toBe(true)
    expect(run.frozenRuntimeTarget?.source, `${skillCase.id} did not use an external runtime`).toBe(
      'external'
    )

    const resultMarker = '__SOMA_SKILL_RESULT__'
    const markerLine = run.text.stdout.split(/\r?\n/u).find((line) => line.startsWith(resultMarker))
    expect(markerLine, `${skillCase.id} produced no structured result`).toBeDefined()
    if (!markerLine) throw new Error(`${skillCase.id} produced no structured result`)
    const execution = JSON.parse(markerLine.slice(resultMarker.length)) as {
      job_id: string
      workspaceCwd: string
      exit_code: number
      stdout: string
      stderr: string
      error: string | null
    }
    expect(execution.job_id).toBe(skillCase.id)
    expect(execution.error, `${skillCase.id} raised in the Skill script`).toBeNull()
    expect(execution.exit_code, `${skillCase.id} exited unsuccessfully`).toBe(0)
    for (const expected of skillCase.expectedStdout) {
      expect(execution.stdout, `${skillCase.id} output missed ${expected}`).toContain(expected)
    }

    let output: Record<string, unknown> | null = null
    if (skillCase.outputFile) {
      const workspaceCwd =
        execution.workspaceCwd ??
        run.cwdAfter ??
        run.cwdBefore ??
        join(storageRoot, 'notebooks', projectId, session.id)
      const outputPath = join(workspaceCwd, skillCase.outputFile)
      const outputContent = await readFile(outputPath, 'utf8')
      for (const expected of skillCase.expectedOutput) {
        expect(outputContent, `${skillCase.id} file output missed ${expected}`).toContain(expected)
      }
      output = {
        name: skillCase.outputFile,
        path: outputPath,
        sha256: sha256(outputContent),
        content: outputContent
      }
    }

    results.push({
      id: skillCase.id,
      version: skill.version,
      install: skill.install,
      localId: skill.localId,
      directoryName: skill.directoryName,
      packageDirectory: packageInfo.packageDirectory,
      packageFiles: {
        skillDocumentSha256: packageInfo.skillDocumentSha256,
        scriptSha256: packageInfo.scriptSha256,
        scriptBytes: packageInfo.scriptBytes
      },
      notebook: {
        runId: run.runId,
        status: run.status,
        runtimeId: run.runtimeId ?? null,
        runtimeSource: run.frozenRuntimeTarget?.source ?? null,
        interpreterPath: run.frozenRuntimeTarget?.interpreterPath ?? null,
        cwdBefore: run.cwdBefore ?? null,
        cwdAfter: run.cwdAfter ?? null
      },
      execution: {
        exitCode: execution.exit_code,
        stdout: execution.stdout,
        stderr: execution.stderr,
        error: execution.error
      },
      output
    })
  }

  const sourceRevision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  const sourceStatus = execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' })
    .split(/\r?\n/u)
    .filter(Boolean)
  const evidence = {
    schemaVersion: 2,
    capturedAt: new Date().toISOString(),
    sourceRevision,
    sourceDirty: sourceStatus.length > 0,
    hostname: process.env.COMPUTERNAME ?? null,
    platform: process.platform,
    storageRoot,
    project: { id: projectId, name: projectName },
    sessionId: session.id,
    pythonPath: notebookPythonBin,
    permissionProfile: session.permissionProfile,
    skills: results
  }
  await writeFile(
    testInfo.outputPath('soma-skill-execution-matrix.json'),
    JSON.stringify(evidence, null, 2) + '\n',
    'utf8'
  )
  await page.screenshot({
    path: testInfo.outputPath('soma-skill-execution-matrix.png'),
    fullPage: true
  })
})
