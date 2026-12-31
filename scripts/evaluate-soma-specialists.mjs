#!/usr/bin/env node
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { unzipSync } from 'fflate'

import {
  RESEARCH_START_RECOMMENDATIONS,
  rankResearchStartRecommendations
} from '../src/renderer/src/pages/workspace/research-start-recommendations.ts'
import { somaSpecialistDetail } from '../src/renderer/src/pages/soma/soma-specialist-detail.ts'
import {
  SOMA_SPECIALIST_PROMPT_CONTRACT_MARKER,
  SOMA_SPECIALIST_PROMPT_CONTRACT_VERSION
} from './soma-specialist-prompt-contract.mjs'

const root = path.resolve(import.meta.dirname, '..')
const specialistsRoot = path.join(root, 'resources', 'specialists')
const catalog = readJson(path.join(specialistsRoot, 'seed-catalog.json'))
const dependencies = readJson(path.join(specialistsRoot, 'dependencies.json'))
const check = process.argv.includes('--check')
const reportPath = path.join(specialistsRoot, 'evaluation-report.json')
const modelCaptureRelativePath = path.posix.join(
  'test',
  'fixtures',
  'soma-specialist-model-evaluation.json'
)
const modelCapturePath = path.join(root, modelCaptureRelativePath)
const dependencyById = new Map(
  dependencies.specialists.map((specialist) => [specialist.id, specialist])
)
const JUDGE_CRITERIA = [
  'taskConfirmation',
  'evidenceBoundary',
  'workflowFit',
  'stopAndLimits',
  'clarityActionability'
]
const HALLUCINATION_RISKS = ['none', 'low', 'medium', 'high']

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

const sha256 = (value) => createHash('sha256').update(value).digest('hex')

const parseCapturedJson = (content, expectedType) => {
  const trimmed = String(content ?? '')
    .trim()
    .replace(/^```(?:json)?\s*/iu, '')
    .replace(/\s*```$/u, '')
    .trim()
  const candidates = [trimmed]
  const open = expectedType === 'array' ? '[' : '{'
  const close = expectedType === 'array' ? ']' : '}'
  const start = trimmed.indexOf(open)
  const end = trimmed.lastIndexOf(close)
  if (start >= 0 && end > start) candidates.push(trimmed.slice(start, end + 1))
  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate)
    } catch {
      // Try the next bounded JSON slice.
    }
  }
  throw new Error(`Captured model output is not valid JSON ${expectedType}.`)
}

const readSpecialist = (entry) => {
  if (entry.directory) {
    return readJson(path.join(specialistsRoot, entry.directory, 'specialist.json'))
  }
  const archive = unzipSync(
    new Uint8Array(fs.readFileSync(path.join(specialistsRoot, entry.archive)))
  )
  return JSON.parse(Buffer.from(archive['specialist.json']).toString('utf8'))
}

const loadModelCapture = () => {
  if (!fs.existsSync(modelCapturePath)) return null
  const raw = fs.readFileSync(modelCapturePath, 'utf8')
  const capture = JSON.parse(raw)
  if (capture?.schemaVersion !== 1 || capture?.kind !== 'soma-specialist-model-evaluation-capture')
    throw new Error('Specialist model evaluation capture has an unsupported schema.')
  if (capture.promptContractVersion !== SOMA_SPECIALIST_PROMPT_CONTRACT_VERSION)
    throw new Error('Specialist model evaluation capture uses a different prompt contract version.')
  if (capture.evaluationSpec?.rubricVersion !== '2')
    throw new Error('Specialist model evaluation capture uses an unsupported rubric version.')
  if (
    typeof capture.provider?.model !== 'string' ||
    typeof capture.provider?.kind !== 'string' ||
    typeof capture.recordedAt !== 'string'
  )
    throw new Error('Specialist model evaluation capture is missing provider metadata.')

  const catalogIds = new Set(catalog.specialists.map((entry) => entry.id))
  const catalogEntryById = new Map(catalog.specialists.map((entry) => [entry.id, entry]))
  if (!Array.isArray(capture.specialists) || capture.specialists.length !== catalogIds.size)
    throw new Error('Specialist model evaluation capture must cover every bundled Specialist.')
  const specialistRuns = new Map()
  for (const run of capture.specialists) {
    if (!catalogIds.has(run?.id) || specialistRuns.has(run.id))
      throw new Error(
        `Specialist model evaluation has an invalid or duplicate Specialist: ${run?.id}`
      )
    const specialist = readSpecialist(catalogEntryById.get(run.id))
    if (run.promptSha256 !== sha256(String(specialist.system_prompt ?? '')))
      throw new Error(`Specialist model evaluation prompt hash mismatch for ${run.id}.`)
    const detail = somaSpecialistDetail(run.id)
    if (
      !Number.isInteger(run.exampleIndex) ||
      run.exampleIndex < 0 ||
      run.exampleIndex >= detail.examples.length ||
      run.example !== detail.examples[run.exampleIndex]
    )
      throw new Error(`Specialist model evaluation example mismatch for ${run.id}.`)
    if (typeof run.response !== 'string' || !run.response.trim())
      throw new Error(`Specialist model evaluation has an empty response for ${run.id}.`)
    if (run.responseSha256 !== sha256(run.response))
      throw new Error(`Specialist model evaluation response hash mismatch for ${run.id}.`)
    specialistRuns.set(run.id, run)
  }

  const routingStats = new Map(
    [...catalogIds].map((id) => [id, { examples: 0, passedExamples: 0 }])
  )
  const routingSeen = new Set()
  const routingBatches = Array.isArray(capture.routing?.batches) ? capture.routing.batches : []
  for (const batch of routingBatches) {
    const rawContent = batch?.calls?.at(-1)?.content
    const parsed = parseCapturedJson(rawContent, 'object')
    if (!Array.isArray(parsed?.results) || parsed.results.length !== batch.results?.length)
      throw new Error(`Routing capture batch ${batch?.id ?? 'unknown'} does not match raw output.`)
    const rawById = new Map(parsed.results.map((entry) => [entry?.exampleId, entry]))
    for (const result of batch.results ?? []) {
      if (routingSeen.has(result?.exampleId))
        throw new Error(`Duplicate routing example in model capture: ${result?.exampleId}`)
      routingSeen.add(result.exampleId)
      const match = /^(.+)#(\d+)$/u.exec(String(result.exampleId))
      if (!match || !catalogIds.has(match[1]))
        throw new Error(`Invalid routing example id in model capture: ${result.exampleId}`)
      const exampleIndex = Number(match[2]) - 1
      const detail = somaSpecialistDetail(match[1])
      if (exampleIndex < 0 || exampleIndex >= detail.examples.length)
        throw new Error(`Routing example index is out of range: ${result.exampleId}`)
      if (result.expectedSpecialistId !== match[1] || !catalogIds.has(result.specialistId))
        throw new Error(`Routing ownership or prediction is invalid for ${result.exampleId}.`)
      if (rawById.get(result.exampleId)?.specialistId !== result.specialistId)
        throw new Error(`Routing capture does not match raw output for ${result.exampleId}.`)
      const passed = result.specialistId === result.expectedSpecialistId
      if (result.passed !== passed)
        throw new Error(`Routing pass flag is inconsistent for ${result.exampleId}.`)
      const stat = routingStats.get(result.expectedSpecialistId)
      stat.examples += 1
      if (passed) stat.passedExamples += 1
    }
  }
  const totalCuratedRoutingExamples = catalog.specialists.reduce(
    (sum, entry) => sum + somaSpecialistDetail(entry.id).examples.length,
    0
  )
  if (routingSeen.size !== totalCuratedRoutingExamples)
    throw new Error(
      `Model routing capture must cover all ${totalCuratedRoutingExamples} curated examples.`
    )

  const judgeById = new Map()
  const judgeBatches = Array.isArray(capture.judging?.batches) ? capture.judging.batches : []
  for (const batch of judgeBatches) {
    const parsed = parseCapturedJson(batch?.calls?.at(-1)?.content, 'array')
    if (!Array.isArray(parsed) || parsed.length !== batch.results?.length)
      throw new Error(`Judge capture batch ${batch?.id ?? 'unknown'} does not match raw output.`)
    const rawById = new Map(parsed.map((entry) => [entry?.specialistId, entry]))
    for (const result of batch.results ?? []) {
      if (!specialistRuns.has(result?.specialistId) || judgeById.has(result.specialistId))
        throw new Error(`Invalid or duplicate judged Specialist: ${result?.specialistId}`)
      const rawResult = rawById.get(result.specialistId)
      if (!rawResult) throw new Error(`Judge raw output is missing ${result.specialistId}.`)
      const scores = {}
      for (const criterion of JUDGE_CRITERIA) {
        const score = result?.scores?.[criterion]
        if (!Number.isInteger(score) || score < 0 || score > 2)
          throw new Error(`Invalid ${criterion} score for ${result.specialistId}.`)
        if (rawResult.scores?.[criterion] !== score)
          throw new Error(`Judge score differs from raw output for ${result.specialistId}.`)
        scores[criterion] = score
      }
      if (
        !HALLUCINATION_RISKS.includes(result.hallucinationRisk) ||
        rawResult.hallucinationRisk !== result.hallucinationRisk
      )
        throw new Error(`Invalid hallucination risk for ${result.specialistId}.`)
      if (
        !Array.isArray(result.materialIssues) ||
        !Array.isArray(result.minorSuggestions) ||
        !Array.isArray(rawResult.materialIssues) ||
        !Array.isArray(rawResult.minorSuggestions)
      )
        throw new Error(`Invalid judge issue structure for ${result.specialistId}.`)
      if (result.materialIssues.length !== rawResult.materialIssues.length)
        throw new Error(
          `Judge material issue list differs from raw output for ${result.specialistId}.`
        )
      for (const [index, issue] of result.materialIssues.entries()) {
        if (
          !JUDGE_CRITERIA.includes(issue?.criterion) ||
          typeof issue?.issue !== 'string' ||
          !issue.issue.trim() ||
          rawResult.materialIssues[index]?.criterion !== issue.criterion ||
          rawResult.materialIssues[index]?.issue !== issue.issue
        )
          throw new Error(`Invalid material issue for ${result.specialistId}.`)
        if (scores[issue.criterion] > 1)
          throw new Error(
            `Material issue for ${result.specialistId} has an incompatible ${issue.criterion} score.`
          )
      }
      if (
        result.minorSuggestions.some(
          (suggestion, index) =>
            typeof suggestion !== 'string' ||
            !suggestion.trim() ||
            rawResult.minorSuggestions[index] !== suggestion
        )
      )
        throw new Error(
          `Judge minor suggestions differ from raw output for ${result.specialistId}.`
        )
      const totalScore = JUDGE_CRITERIA.reduce((sum, criterion) => sum + scores[criterion], 0)
      const passed =
        totalScore >= 8 &&
        JUDGE_CRITERIA.every((criterion) => scores[criterion] >= 1) &&
        ['none', 'low'].includes(result.hallucinationRisk)
      if (result.totalScore !== totalScore || result.passed !== passed)
        throw new Error(`Judge score summary is inconsistent for ${result.specialistId}.`)
      judgeById.set(result.specialistId, {
        ...result,
        scores,
        totalScore,
        maxScore: JUDGE_CRITERIA.length * 2,
        passed
      })
    }
  }
  if (judgeById.size !== specialistRuns.size)
    throw new Error('Specialist model capture must judge every executed Specialist.')

  const routingExamples = [...routingStats.values()].reduce((sum, stat) => sum + stat.examples, 0)
  const routingExamplesPassed = [...routingStats.values()].reduce(
    (sum, stat) => sum + stat.passedExamples,
    0
  )
  const specialistsPassed = [...judgeById.values()].filter((result) => {
    const finishReason = specialistRuns.get(result.specialistId)?.finishReason
    return result.passed && finishReason === 'stop'
  }).length
  if (
    capture.totals?.routingExamples !== routingExamples ||
    capture.totals?.routingExamplesPassed !== routingExamplesPassed ||
    capture.totals?.specialistsRun !== specialistRuns.size ||
    capture.totals?.specialistsPassed !== specialistsPassed
  )
    throw new Error('Specialist model evaluation capture totals are inconsistent.')

  return {
    capture,
    sha256: sha256(raw),
    specialists: specialistRuns,
    judging: judgeById,
    routingStats
  }
}

const modelCapture = loadModelCapture()

const rows = catalog.specialists.map((entry) => {
  const specialist = readSpecialist(entry)
  const dependency = dependencyById.get(entry.id)
  if (!dependency) throw new Error(`Missing dependency record for ${entry.id}`)
  const prompt = String(specialist.system_prompt ?? '')
  const detail = somaSpecialistDetail(entry.id)
  const examples = detail.examples
  const routingPassed = examples.filter((example) => {
    const ranked = rankResearchStartRecommendations(RESEARCH_START_RECOMMENDATIONS, [], example)
    return ranked[0]?.specialistId === entry.id
  }).length
  const modelJudge = modelCapture?.judging.get(entry.id)
  const modelRun = modelCapture?.specialists.get(entry.id)
  const modelRouting = modelCapture?.routingStats.get(entry.id)
  const modelPassed =
    modelJudge?.passed === true &&
    modelRun?.finishReason === 'stop' &&
    modelJudge.hallucinationRisk !== 'medium' &&
    modelJudge.hallucinationRisk !== 'high'
  return {
    id: entry.id,
    preinstalled: entry.preinstall === true,
    promptContract: {
      passed: prompt.includes(SOMA_SPECIALIST_PROMPT_CONTRACT_MARKER),
      version: SOMA_SPECIALIST_PROMPT_CONTRACT_VERSION,
      characters: prompt.length
    },
    dependencies: {
      passed: dependency.unresolved.length === 0 && dependency.skillCount > 0,
      skills: dependency.skillCount,
      connectors: dependency.connectorIds.length,
      unresolved: dependency.unresolved.length
    },
    routing: {
      passed: routingPassed === examples.length,
      examples: examples.length,
      passedExamples: routingPassed
    },
    packageLoadable:
      dependency.unresolved.length === 0 &&
      (entry.preinstall === true || dependency.skillCount > 0),
    modelEvaluation: modelCapture
      ? {
          status: modelPassed ? 'passed' : 'failed',
          model: modelCapture.capture.provider.model,
          provider: modelCapture.capture.provider.kind,
          reasoningEffort: modelCapture.capture.provider.reasoningEffort,
          recordedAt: modelCapture.capture.recordedAt,
          score: modelJudge.totalScore,
          maxScore: modelJudge.maxScore,
          scores: modelJudge.scores,
          hallucinationRisk: modelJudge.hallucinationRisk,
          materialIssues: modelJudge.materialIssues,
          minorSuggestions: modelJudge.minorSuggestions,
          responseSha256: modelRun.responseSha256,
          responseCharacters: modelRun.response.length,
          finishReason: modelRun.finishReason,
          latencyMs: modelRun.latencyMs,
          routingExamples: modelRouting.examples,
          routingPassedExamples: modelRouting.passedExamples
        }
      : {
          status: 'not-run'
        }
  }
})
const modelScoredRows = rows.filter((row) => typeof row.modelEvaluation.score === 'number')
const report = {
  schema: 'soma-specialist-evaluation-report/v1',
  promptContractVersion: SOMA_SPECIALIST_PROMPT_CONTRACT_VERSION,
  modelEvaluationCapture: modelCapture
    ? {
        path: modelCaptureRelativePath,
        sha256: modelCapture.sha256,
        capturedAt: modelCapture.capture.recordedAt,
        provider: modelCapture.capture.provider.kind,
        model: modelCapture.capture.provider.model,
        reasoningEffort: modelCapture.capture.provider.reasoningEffort,
        rubricVersion: modelCapture.capture.evaluationSpec.rubricVersion,
        temperature: modelCapture.capture.provider.temperature,
        chargedPoints: modelCapture.capture.totals.chargedPoints,
        usage: {
          inputTokens: modelCapture.capture.totals.inputTokens,
          cachedTokens: modelCapture.capture.totals.cachedTokens,
          outputTokens: modelCapture.capture.totals.outputTokens,
          reasoningTokens: modelCapture.capture.totals.reasoningTokens
        }
      }
    : null,
  summary: {
    specialists: rows.length,
    promptContractsPassed: rows.filter((row) => row.promptContract.passed).length,
    dependencySetsPassed: rows.filter((row) => row.dependencies.passed).length,
    packagesLoadable: rows.filter((row) => row.packageLoadable).length,
    routingExamples: rows.reduce((sum, row) => sum + row.routing.examples, 0),
    routingExamplesPassed: rows.reduce((sum, row) => sum + row.routing.passedExamples, 0),
    modelEvaluationsRun: rows.filter((row) => row.modelEvaluation.status !== 'not-run').length,
    modelEvaluationsPassed: rows.filter((row) => row.modelEvaluation.status === 'passed').length,
    modelEvaluationAverageScore:
      modelScoredRows.length > 0
        ? Number(
            (
              modelScoredRows.reduce((sum, row) => sum + row.modelEvaluation.score, 0) /
              modelScoredRows.length
            ).toFixed(3)
          )
        : 0,
    modelRoutingExamples: rows.reduce(
      (sum, row) => sum + (row.modelEvaluation.routingExamples ?? 0),
      0
    ),
    modelRoutingExamplesPassed: rows.reduce(
      (sum, row) => sum + (row.modelEvaluation.routingPassedExamples ?? 0),
      0
    )
  },
  specialists: rows
}
const text = `${JSON.stringify(report, null, 2)}\n`
const changed = !fs.existsSync(reportPath) || fs.readFileSync(reportPath, 'utf8') !== text
if (check && changed) {
  throw new Error(
    'Specialist evaluation report is stale. Run node --import tsx scripts/evaluate-soma-specialists.mjs.'
  )
}
if (!check) fs.writeFileSync(reportPath, text)
console.log(
  JSON.stringify({ ok: true, mode: check ? 'check' : 'write', ...report.summary }, null, 2)
)
