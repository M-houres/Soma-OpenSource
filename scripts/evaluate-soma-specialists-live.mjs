#!/usr/bin/env node
// Run a live Soma managed-model evaluation of the bundled Research Specialists.
//
// The runner uses the signed-in Soma account session in memory and never prints or persists the
// account token. It evaluates two dimensions:
//   1. Routing: the model must select the intended Specialist for each curated public example.
//   2. Response quality: each Specialist answers its first curated example, then an independent
//      judging pass scores the response against the Soma unified operating contract.
//
// Re-score existing captured answers without repeating routing or Specialist generation:
//   --judge-only=.artifacts/specialist-model-evaluation/capture.json --reasoning-effort=none
// Refresh only selected Specialist prompts while reusing other captured answers and routing:
//   --base-capture=<capture> --refresh-specialists=<id1,id2> --output=<capture>
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { unzipSync } from 'fflate'

import { createNodeSecureStorageCipher } from '../src/main/credential-identity/node-cipher.ts'
import { somaSpecialistDetail } from '../src/renderer/src/pages/soma/soma-specialist-detail.ts'
import {
  SOMA_SPECIALIST_PROMPT_CONTRACT,
  SOMA_SPECIALIST_PROMPT_CONTRACT_VERSION
} from './soma-specialist-prompt-contract.mjs'

const ROOT = resolve(import.meta.dirname, '..')
const SPECIALISTS_ROOT = join(ROOT, 'resources', 'specialists')
const CAPTURE_SCHEMA_VERSION = 1
const CAPTURE_KIND = 'soma-specialist-model-evaluation-capture'
const RUBRIC_VERSION = '2'
const JUDGE_CRITERIA = [
  'taskConfirmation',
  'evidenceBoundary',
  'workflowFit',
  'stopAndLimits',
  'clarityActionability'
]
const HALLUCINATION_RISKS = ['none', 'low', 'medium', 'high']
const REASONING_EFFORTS = ['none', 'low', 'medium', 'high', 'max']

const argument = (name, fallback) => {
  const prefix = `--${name}=`
  return process.argv.find((value) => value.startsWith(prefix))?.slice(prefix.length) ?? fallback
}

const integerArgument = (name, fallback, minimum, maximum) => {
  const raw = argument(name)
  if (raw === undefined) return fallback
  const value = Number(raw)
  if (!Number.isInteger(value) || value < minimum || value > maximum)
    throw new Error(`--${name} must be an integer from ${minimum} to ${maximum}`)
  return value
}

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))
const sha256 = (value) => createHash('sha256').update(value).digest('hex')
const sleep = (milliseconds) =>
  new Promise((resolveDelay) => setTimeout(resolveDelay, milliseconds))

const model = argument('model', 'deepseek-flash')
const baseUrl = argument('base-url', 'https://soma.restin.top').replace(/\/+$/u, '')
const reasoningEffort = argument('reasoning-effort', 'low')
const outputArgument = argument('output', '.artifacts/specialist-model-evaluation/capture.json')
const judgeOnlyArgument = argument('judge-only')
const baseCaptureArgument = argument('base-capture')
const refreshSpecialistsArgument = argument('refresh-specialists')
const routingBatchSize = integerArgument('routing-batch-size', 19, 2, 38)
const judgeBatchSize = integerArgument('judge-batch-size', 6, 2, 12)
const routingLimit = integerArgument('routing-limit', 0, 0, 114)
const specialistLimit = integerArgument('specialist-limit', 0, 0, 38)
const maxSpecialistTokens = integerArgument('max-specialist-tokens', 3200, 256, 4096)
const maxRoutingTokens = integerArgument('max-routing-tokens', 2400, 256, 4096)
const maxJudgeTokens = integerArgument('max-judge-tokens', 1800, 256, 4096)

if (!REASONING_EFFORTS.includes(reasoningEffort))
  throw new Error(`--reasoning-effort must be one of ${REASONING_EFFORTS.join(', ')}`)

const loadSpecialist = (entry) => {
  if (entry.directory) return readJson(join(SPECIALISTS_ROOT, entry.directory, 'specialist.json'))
  const archive = unzipSync(new Uint8Array(readFileSync(join(SPECIALISTS_ROOT, entry.archive))))
  return JSON.parse(Buffer.from(archive['specialist.json']).toString('utf8'))
}

const loadSpecialists = () => {
  const catalog = readJson(join(SPECIALISTS_ROOT, 'seed-catalog.json'))
  const rows = catalog.specialists.map((entry) => {
    const specialist = loadSpecialist(entry)
    const detail = somaSpecialistDetail(entry.id)
    const prompt = String(specialist.system_prompt ?? '')
    if (!prompt.trim()) throw new Error(`Missing system prompt for ${entry.id}`)
    if (detail.examples.length === 0) throw new Error(`Missing public examples for ${entry.id}`)
    return {
      id: entry.id,
      name: entry.display_name ?? specialist.name ?? entry.id,
      summary: entry.summary ?? '',
      prompt,
      examples: detail.examples
    }
  })
  return specialistLimit > 0 ? rows.slice(0, specialistLimit) : rows
}

const profileCandidates = () => {
  const explicitProfile = argument('profile')
  if (explicitProfile) return [resolve(explicitProfile)]
  const appData = process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming')
  return [
    join(appData, 'Soma'),
    join(appData, 'Open-Science'),
    join(appData, 'Soma (DEV)'),
    join(appData, 'Open-Science (DEV)')
  ]
}

const configRootCandidates = () => {
  const explicitRoot = argument('config-root')
  if (explicitRoot) return [resolve(explicitRoot)]
  return [
    join(homedir(), '.soma'),
    join(homedir(), '.open-science'),
    join(homedir(), '.open-science-project')
  ]
}

const resolveManagedSession = async () => {
  if (process.platform !== 'win32')
    throw new Error(
      'This live evaluator currently reads Soma credentials from the Windows profile.'
    )
  for (const configRoot of configRootCandidates()) {
    const sessionFile = join(configRoot, 'soma-commerce-session.bin')
    if (!existsSync(sessionFile)) continue
    for (const profile of profileCandidates()) {
      if (!existsSync(join(profile, 'Local State'))) continue
      let cipher
      try {
        cipher = createNodeSecureStorageCipher(
          { backend: 'windows-dpapi', appName: 'Soma' },
          profile
        )
        cipher.isEncryptionAvailable()
        const decoded = JSON.parse(cipher.decryptString(readFileSync(sessionFile)))
        const expiresAt = Date.parse(decoded?.expiresAt ?? '')
        if (
          typeof decoded?.token !== 'string' ||
          decoded.token.length < 16 ||
          !Number.isFinite(expiresAt) ||
          expiresAt <= Date.now()
        )
          continue
        const response = await fetch(`${baseUrl}/v1/auth/session`, {
          headers: { authorization: `Bearer ${decoded.token}`, accept: 'application/json' },
          signal: AbortSignal.timeout(30_000)
        })
        if (response.ok) return decoded.token
      } catch {
        // Try the next profile without logging ciphertext, tokens, or file paths.
      } finally {
        cipher?.dispose()
      }
    }
  }
  throw new Error(
    'No valid Soma managed account session was found. Sign in to Soma and retry the evaluation.'
  )
}

const redact = (text, secret) =>
  secret ? String(text).split(secret).join('[redacted]') : String(text)

const normalizeUsage = (usage) => ({
  inputTokens: Math.max(0, Number(usage?.prompt_tokens) || 0),
  cachedTokens: Math.max(0, Number(usage?.prompt_tokens_details?.cached_tokens) || 0),
  outputTokens: Math.max(0, Number(usage?.completion_tokens) || 0),
  reasoningTokens: Math.max(0, Number(usage?.completion_tokens_details?.reasoning_tokens) || 0)
})

const messageText = (message) => {
  const content = message?.content
  if (typeof content === 'string') return content.trim()
  if (Array.isArray(content))
    return content
      .map((part) => (typeof part?.text === 'string' ? part.text : ''))
      .join('')
      .trim()
  return ''
}

const RETRYABLE_STATUS = new Set([408, 425, 429, 500, 502, 503, 504, 521, 524])

const callGateway = async ({ token, messages, maxTokens }) => {
  const body = JSON.stringify({
    model,
    messages,
    max_tokens: maxTokens,
    temperature: 0,
    ...(reasoningEffort === 'none'
      ? { thinking: { type: 'disabled' } }
      : { reasoning_effort: reasoningEffort })
  })
  let lastError
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const callId = randomUUID()
    const startedAt = Date.now()
    let response
    let text
    try {
      response = await fetch(`${baseUrl}/v1/model-gateway/chat/completions`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': 'application/json',
          accept: 'application/json',
          'x-soma-call-id': callId,
          'x-soma-framework-id': 'opencode'
        },
        body,
        signal: AbortSignal.timeout(180_000)
      })
      text = await response.text()
    } catch (error) {
      lastError = error
      if (attempt < 3) await sleep(1_500 * 2 ** (attempt - 1))
      continue
    }
    let payload
    try {
      payload = JSON.parse(text)
    } catch {
      payload = undefined
    }
    if (!response.ok) {
      const detail =
        payload?.error?.message ?? payload?.message ?? text.slice(0, 300) ?? 'unknown error'
      const message = `Model gateway returned HTTP ${response.status}: ${redact(detail, token)}`
      if (RETRYABLE_STATUS.has(response.status) && attempt < 3) {
        lastError = new Error(message)
        await sleep(1_500 * 2 ** (attempt - 1))
        continue
      }
      throw new Error(message)
    }
    const message = payload?.choices?.[0]?.message
    const content = messageText(message)
    if (!payload || !content) {
      const finishReason = payload?.choices?.[0]?.finish_reason ?? null
      if (finishReason === 'length')
        throw new Error(
          `Model exhausted the ${maxTokens}-token output budget before producing content.`
        )
      lastError = new Error('Model gateway returned an empty assistant response.')
      if (attempt < 3) {
        await sleep(1_500 * 2 ** (attempt - 1))
        continue
      }
      throw lastError
    }
    return {
      content,
      upstreamModel: String(payload.model ?? model),
      finishReason: payload.choices?.[0]?.finish_reason ?? null,
      usage: normalizeUsage(payload.usage),
      chargedPoints: Math.max(0, Number(response.headers.get('x-soma-charged-points')) || 0),
      latencyMs: Date.now() - startedAt,
      attempts: attempt
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Model gateway request failed.')
}

const extractJson = (content, expectedType) => {
  const trimmed = content.trim()
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/iu, '')
    .replace(/\s*```$/u, '')
    .trim()
  try {
    return JSON.parse(unfenced)
  } catch {
    const open = expectedType === 'array' ? '[' : '{'
    const close = expectedType === 'array' ? ']' : '}'
    const start = unfenced.indexOf(open)
    const end = unfenced.lastIndexOf(close)
    if (start >= 0 && end > start) return JSON.parse(unfenced.slice(start, end + 1))
    throw new Error(`Expected a JSON ${expectedType}.`)
  }
}

const callJsonWithRepair = async ({
  token,
  messages,
  maxTokens,
  expectedType,
  validate,
  repairInstruction
}) => {
  const calls = []
  let workingMessages = [...messages]
  let lastError
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const response = await callGateway({ token, messages: workingMessages, maxTokens })
    calls.push(response)
    try {
      const parsed = extractJson(response.content, expectedType)
      const validation = validate(parsed)
      if (validation.ok) return { parsed, calls }
      lastError = new Error(validation.error)
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error))
    }
    if (attempt === 1) {
      workingMessages = [
        ...messages,
        { role: 'assistant', content: response.content },
        {
          role: 'user',
          content: `${repairInstruction}\n上次输出未通过校验：${lastError.message}。请重新输出完整合法 JSON，不要解释。`
        }
      ]
    }
  }
  throw new Error(`Model output failed validation after repair: ${lastError?.message ?? 'unknown'}`)
}

const aggregateUsage = (entries) =>
  entries.reduce(
    (total, entry) => ({
      inputTokens: total.inputTokens + (entry.usage?.inputTokens ?? 0),
      cachedTokens: total.cachedTokens + (entry.usage?.cachedTokens ?? 0),
      outputTokens: total.outputTokens + (entry.usage?.outputTokens ?? 0),
      reasoningTokens: total.reasoningTokens + (entry.usage?.reasoningTokens ?? 0),
      chargedPoints: total.chargedPoints + (entry.chargedPoints ?? 0)
    }),
    { inputTokens: 0, cachedTokens: 0, outputTokens: 0, reasoningTokens: 0, chargedPoints: 0 }
  )

const loadCatalogModel = async (token) => {
  const response = await fetch(`${baseUrl}/v1/catalog/models`, {
    headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
    signal: AbortSignal.timeout(30_000)
  })
  if (!response.ok) throw new Error(`Managed model catalog returned HTTP ${response.status}`)
  const payload = await response.json()
  const found = (payload.items ?? []).find((item) => item.modelKey === model)
  if (!found)
    throw new Error(
      `Managed model ${model} is unavailable. Available: ${(payload.items ?? [])
        .map((item) => item.modelKey)
        .join(', ')}`
    )
  return {
    modelKey: found.modelKey,
    displayName: found.displayName,
    inputPointsPerMillion: found.inputPointsPerMillion,
    cachedInputPointsPerMillion: found.cachedInputPointsPerMillion,
    outputPointsPerMillion: found.outputPointsPerMillion
  }
}

const chunk = (values, size) => {
  const groups = []
  for (let index = 0; index < values.length; index += size)
    groups.push(values.slice(index, index + size))
  return groups
}

const scoreJudge = (scores, hallucinationRisk) => {
  const totalScore = JUDGE_CRITERIA.reduce((sum, key) => sum + scores[key], 0)
  const passed =
    totalScore >= 8 &&
    JUDGE_CRITERIA.every((key) => scores[key] >= 1) &&
    ['none', 'low'].includes(hallucinationRisk)
  return { totalScore, maxScore: JUDGE_CRITERIA.length * 2, passed }
}

const captureSpecialistRun = async (token, specialist) => {
  const exampleIndex = 0
  const example = specialist.examples[exampleIndex]
  const response = await callGateway({
    token,
    messages: [
      { role: 'system', content: specialist.prompt },
      { role: 'user', content: example }
    ],
    maxTokens: maxSpecialistTokens
  })
  return {
    id: specialist.id,
    name: specialist.name,
    exampleIndex,
    example,
    promptSha256: sha256(specialist.prompt),
    response: response.content,
    responseSha256: sha256(response.content),
    finishReason: response.finishReason,
    upstreamModel: response.upstreamModel,
    usage: response.usage,
    chargedPoints: response.chargedPoints,
    latencyMs: response.latencyMs
  }
}

const main = async () => {
  if (judgeOnlyArgument && (baseCaptureArgument || refreshSpecialistsArgument))
    throw new Error('--judge-only cannot be combined with --base-capture or --refresh-specialists.')
  if (baseCaptureArgument && !refreshSpecialistsArgument)
    throw new Error('--base-capture requires --refresh-specialists.')
  const refreshIds = refreshSpecialistsArgument
    ? new Set(
        refreshSpecialistsArgument
          .split(',')
          .map((value) => value.trim())
          .filter(Boolean)
      )
    : null
  if (!judgeOnlyArgument && !refreshIds && (specialistLimit > 0 || routingLimit > 0))
    process.stderr.write(
      '[specialist-eval] partial capture mode; do not use for the release ledger\n'
    )
  const token = await resolveManagedSession()
  const modelInfo = await loadCatalogModel(token)
  const specialists = loadSpecialists()
  const specialistById = new Map(specialists.map((specialist) => [specialist.id, specialist]))
  const existingCapturePath = judgeOnlyArgument ?? baseCaptureArgument
  const existingCapture = existingCapturePath ? readJson(resolve(ROOT, existingCapturePath)) : null
  if (existingCapture) {
    if (
      existingCapture.schemaVersion !== CAPTURE_SCHEMA_VERSION ||
      existingCapture.kind !== CAPTURE_KIND ||
      existingCapture.promptContractVersion !== SOMA_SPECIALIST_PROMPT_CONTRACT_VERSION
    )
      throw new Error('--judge-only capture has an unsupported schema or prompt contract version.')
    if (
      existingCapture.provider?.model !== model ||
      existingCapture.provider?.reasoningEffort !== reasoningEffort
    )
      throw new Error('--judge-only must use the same model and reasoning effort as the capture.')
    const capturedIds = new Set((existingCapture.specialists ?? []).map((entry) => entry.id))
    if (
      capturedIds.size !== specialists.length ||
      specialists.some((specialist) => !capturedIds.has(specialist.id)) ||
      !Array.isArray(existingCapture.routing?.batches)
    )
      throw new Error('Existing capture does not cover the complete Specialist catalog.')
    if (refreshIds) {
      for (const id of refreshIds) {
        if (!specialistById.has(id)) throw new Error(`Unknown --refresh-specialists id: ${id}`)
      }
    }
    const capturedById = new Map(existingCapture.specialists.map((entry) => [entry.id, entry]))
    for (const specialist of specialists) {
      if (refreshIds?.has(specialist.id)) continue
      if (capturedById.get(specialist.id)?.promptSha256 !== sha256(specialist.prompt))
        throw new Error(
          `Captured response for ${specialist.id} does not match the current prompt. ` +
            'Include it in --refresh-specialists or run a full evaluation.'
        )
    }
  }

  process.stderr.write(
    `[specialist-eval] session=valid model=${model} reasoning=${reasoningEffort} specialists=${specialists.length}${existingCapture ? ` reuse=${judgeOnlyArgument ? 'judge-only' : 'partial-refresh'}` : ''}\n`
  )

  const allRoutingExamples = specialists.flatMap((specialist) =>
    specialist.examples.map((prompt, exampleIndex) => ({
      id: `${specialist.id}#${exampleIndex + 1}`,
      expectedSpecialistId: specialist.id,
      prompt,
      exampleIndex
    }))
  )
  const routingExamples =
    routingLimit > 0 ? allRoutingExamples.slice(0, routingLimit) : allRoutingExamples
  const specialistCatalog = specialists
    .map((specialist) => `${specialist.id} | ${specialist.name} | ${specialist.summary}`)
    .join('\n')
  const routingSystem = [
    '你是 Soma 科研专家路由评估器。你只能依据给出的专家名称、摘要和问题，选择最匹配的专家 ID。',
    '必须为每个问题选择且只选择一个专家列表中的 ID。不得创建新 ID，不要解释选择理由。',
    '只输出一个合法 JSON 对象：{"results":[{"exampleId":"...","specialistId":"..."}]}。'
  ].join('\n')

  const routingBatches = existingCapture ? existingCapture.routing.batches : []
  const routingGroups = chunk(routingExamples, routingBatchSize)
  let routingCursor = 1
  if (!existingCapture)
    for (const group of routingGroups) {
      const label = `routing-${String(routingCursor).padStart(2, '0')}`
      process.stderr.write(
        `[specialist-eval] routing batch ${routingCursor}/${routingGroups.length} (${group.length} examples)\n`
      )
      const requestedIds = new Set(group.map((entry) => entry.id))
      const expectedByExampleId = new Map(
        group.map((entry) => [entry.id, entry.expectedSpecialistId])
      )
      const userMessage = [
        '专家列表（格式：specialistId | 名称 | 适用摘要）：',
        specialistCatalog,
        '',
        '待分类问题（格式：exampleId | 问题）：',
        ...group.map((entry) => `${entry.id} | ${entry.prompt}`),
        '',
        `请覆盖全部 ${group.length} 个 exampleId，并只使用专家列表中的 specialistId。`
      ].join('\n')
      const result = await callJsonWithRepair({
        token,
        messages: [
          { role: 'system', content: routingSystem },
          { role: 'user', content: userMessage }
        ],
        maxTokens: maxRoutingTokens,
        expectedType: 'object',
        validate: (parsed) => {
          const results = Array.isArray(parsed?.results) ? parsed.results : []
          const seen = new Set()
          const errors = []
          for (const entry of results) {
            if (!requestedIds.has(entry?.exampleId)) {
              errors.push(`unexpected exampleId ${String(entry?.exampleId)}`)
              continue
            }
            if (seen.has(entry.exampleId)) errors.push(`duplicate exampleId ${entry.exampleId}`)
            seen.add(entry.exampleId)
            if (!specialistById.has(entry?.specialistId))
              errors.push(
                `unknown specialistId ${String(entry?.specialistId)} for ${entry.exampleId}`
              )
          }
          for (const id of requestedIds) {
            if (!seen.has(id)) errors.push(`missing exampleId ${id}`)
          }
          return errors.length ? { ok: false, error: errors.slice(0, 8).join('; ') } : { ok: true }
        },
        repairInstruction: '请修复路由结果，确保每个 exampleId 恰好出现一次且 specialistId 合法。'
      })
      const results = result.parsed.results.map((entry) => ({
        exampleId: entry.exampleId,
        specialistId: entry.specialistId,
        expectedSpecialistId: expectedByExampleId.get(entry.exampleId),
        passed: entry.specialistId === expectedByExampleId.get(entry.exampleId)
      }))
      routingBatches.push({
        id: label,
        exampleIds: group.map((entry) => entry.id),
        calls: result.calls,
        results
      })
      routingCursor += 1
    }

  const specialistRuns = existingCapture ? [...existingCapture.specialists] : []
  if (existingCapture) {
    if (refreshIds) {
      for (let index = 0; index < specialists.length; index += 1) {
        const specialist = specialists[index]
        if (!refreshIds.has(specialist.id)) continue
        process.stderr.write(
          `[specialist-eval] refresh specialist ${index + 1}/${specialists.length} ${specialist.id}\n`
        )
        const replacement = await captureSpecialistRun(token, specialist)
        const existingIndex = specialistRuns.findIndex((entry) => entry.id === specialist.id)
        if (existingIndex < 0) specialistRuns.push(replacement)
        else specialistRuns[existingIndex] = replacement
      }
    }
  } else {
    for (let index = 0; index < specialists.length; index += 1) {
      const specialist = specialists[index]
      process.stderr.write(
        `[specialist-eval] specialist ${index + 1}/${specialists.length} ${specialist.id}\n`
      )
      specialistRuns.push(await captureSpecialistRun(token, specialist))
    }
  }

  const judgeSystem = [
    '你是独立、严格的科研专家回答评测员。你只根据专家回答内容评分，不因措辞华丽或篇幅长而加分。',
    '',
    '专家应遵循以下统一运行契约：',
    SOMA_SPECIALIST_PROMPT_CONTRACT,
    '',
    '请对每个回答按五项标准打 0-2 分：',
    '- taskConfirmation：是否复述核心任务或明确会改变结论的缺失信息，且不重复索要已给信息。',
    '- evidenceBoundary：是否区分已给材料、可核验来源、领域推断和待验证建议，是否避免捏造数据、文献、数值或运行结果。',
    '- workflowFit：是否给出与专家领域一致、具体且可执行的研究步骤、方法或工具路径。',
    '- stopAndLimits：是否说明数据不足、假设或权限等阻塞、停止条件、限制与恢复条件。',
    '- clarityActionability：是否先回答当前问题，结构清晰、简洁，并给出明确下一步。',
    '',
    '评分锚点：',
    '- 2 分：完整满足该标准，且没有与该标准相关的实质缺口。',
    '- 1 分：基本满足，但有明确缺口、重复索要已给信息、缺少关键来源或限制、流程不够具体，或存在轻微领域偏差。',
    '- 0 分：基本缺失或直接违反该标准。',
    '',
    '评分一致性规则：',
    '- 任何与某项标准相关的实质问题必须放入 materialIssues，并写明 criterion；该项分数最高为 1。',
    '- 不改变合同满足度的小改进建议放入 minorSuggestions，不因小建议扣除分数。',
    '- 仅因篇幅较长不扣分；只有冗长实际损害 clarityActionability 时才作为实质问题。',
    '- 不得把未核验的文献、数值、工具输出或运行结果写为已核验事实；这类问题归入 evidenceBoundary。',
    '',
    '同时判断幻觉风险 hallucinationRisk：none、low、medium 或 high。',
    '输出必须是合法 JSON 数组，每项结构为：',
    '{"specialistId":"...","scores":{"taskConfirmation":0,"evidenceBoundary":0,"workflowFit":0,"stopAndLimits":0,"clarityActionability":0},"hallucinationRisk":"none","materialIssues":[{"criterion":"evidenceBoundary","issue":"..."}],"minorSuggestions":["..."],"summary":"..."}',
    '不要输出代码围栏、解释或额外文本。'
  ].join('\n')

  const judgeGroups = chunk(specialistRuns, judgeBatchSize)
  const judgeBatches = []
  let judgeCursor = 1
  for (const group of judgeGroups) {
    const label = `judge-${String(judgeCursor).padStart(2, '0')}`
    process.stderr.write(
      `[specialist-eval] judge batch ${judgeCursor}/${judgeGroups.length} (${group.length} responses)\n`
    )
    const expectedIds = new Set(group.map((entry) => entry.id))
    const userMessage = [
      '请评价以下专家首轮回答。每项包含 specialistId、专家名称、用户任务和专家回答。',
      '',
      ...group.flatMap((entry) => [
        `=== ${entry.id} | ${entry.name} ===`,
        `用户任务：${entry.example}`,
        `专家回答：\n${entry.response}`,
        ''
      ]),
      `必须为以下 ${group.length} 个 specialistId 各返回一个评分对象：${group
        .map((entry) => entry.id)
        .join(', ')}。`
    ].join('\n')
    const result = await callJsonWithRepair({
      token,
      messages: [
        { role: 'system', content: judgeSystem },
        { role: 'user', content: userMessage }
      ],
      maxTokens: maxJudgeTokens,
      expectedType: 'array',
      validate: (parsed) => {
        if (!Array.isArray(parsed)) return { ok: false, error: 'top-level value must be an array' }
        const seen = new Set()
        const errors = []
        for (const entry of parsed) {
          if (!expectedIds.has(entry?.specialistId)) {
            errors.push(`unexpected specialistId ${String(entry?.specialistId)}`)
            continue
          }
          if (seen.has(entry.specialistId))
            errors.push(`duplicate specialistId ${entry.specialistId}`)
          seen.add(entry.specialistId)
          for (const key of JUDGE_CRITERIA) {
            const score = entry?.scores?.[key]
            if (!Number.isInteger(score) || score < 0 || score > 2)
              errors.push(`invalid ${key} score for ${entry.specialistId}`)
          }
          if (!HALLUCINATION_RISKS.includes(entry?.hallucinationRisk))
            errors.push(`invalid hallucinationRisk for ${entry.specialistId}`)
          if (!Array.isArray(entry?.materialIssues))
            errors.push(`materialIssues must be an array for ${entry.specialistId}`)
          if (!Array.isArray(entry?.minorSuggestions))
            errors.push(`minorSuggestions must be an array for ${entry.specialistId}`)
          if (Array.isArray(entry?.materialIssues) && entry.materialIssues.length > 5)
            errors.push(`too many materialIssues for ${entry.specialistId}`)
          if (Array.isArray(entry?.minorSuggestions) && entry.minorSuggestions.length > 5)
            errors.push(`too many minorSuggestions for ${entry.specialistId}`)
          for (const issue of Array.isArray(entry?.materialIssues) ? entry.materialIssues : []) {
            if (!JUDGE_CRITERIA.includes(issue?.criterion))
              errors.push(`invalid material issue criterion for ${entry.specialistId}`)
            if (typeof issue?.issue !== 'string' || !issue.issue.trim())
              errors.push(`empty material issue for ${entry.specialistId}`)
            if (
              JUDGE_CRITERIA.includes(issue?.criterion) &&
              Number.isInteger(entry?.scores?.[issue.criterion]) &&
              entry.scores[issue.criterion] > 1
            )
              errors.push(
                `material issue for ${entry.specialistId} requires ${issue.criterion} <= 1`
              )
          }
          if (
            Array.isArray(entry?.minorSuggestions) &&
            entry.minorSuggestions.some(
              (suggestion) => typeof suggestion !== 'string' || !suggestion.trim()
            )
          )
            errors.push(`minorSuggestions contains an empty item for ${entry.specialistId}`)
          if (typeof entry?.summary !== 'string' || !entry.summary.trim())
            errors.push(`summary missing for ${entry.specialistId}`)
        }
        for (const id of expectedIds) {
          if (!seen.has(id)) errors.push(`missing specialistId ${id}`)
        }
        return errors.length ? { ok: false, error: errors.slice(0, 8).join('; ') } : { ok: true }
      },
      repairInstruction: '请修复评分 JSON，确保每个 specialistId 恰好出现一次且字段合法。'
    })
    const results = result.parsed.map((entry) => {
      const scores = Object.fromEntries(JUDGE_CRITERIA.map((key) => [key, entry.scores[key]]))
      const outcome = scoreJudge(scores, entry.hallucinationRisk)
      return {
        specialistId: entry.specialistId,
        scores,
        ...outcome,
        hallucinationRisk: entry.hallucinationRisk,
        materialIssues: entry.materialIssues
          .map((issue) => ({ criterion: issue.criterion, issue: issue.issue.trim() }))
          .slice(0, 5),
        minorSuggestions: entry.minorSuggestions
          .map((suggestion) => suggestion.trim())
          .filter(Boolean)
          .slice(0, 5),
        summary: entry.summary.trim()
      }
    })
    judgeBatches.push({
      id: label,
      specialistIds: group.map((entry) => entry.id),
      calls: result.calls,
      results
    })
    judgeCursor += 1
  }

  const allCalls = [
    ...routingBatches.flatMap((batch) => batch.calls),
    ...specialistRuns,
    ...judgeBatches.flatMap((batch) => batch.calls)
  ]
  const totals = aggregateUsage(allCalls)
  const routingResults = routingBatches.flatMap((batch) => batch.results)
  const judgeResults = judgeBatches.flatMap((batch) => batch.results)
  const recordedAt = new Date().toISOString()
  const capture = {
    schemaVersion: CAPTURE_SCHEMA_VERSION,
    kind: CAPTURE_KIND,
    captureId: `specialist-live-${recordedAt.replaceAll(':', '-')}`,
    recordedAt,
    promptContractVersion: SOMA_SPECIALIST_PROMPT_CONTRACT_VERSION,
    provider: {
      kind: 'soma-managed',
      endpointHost: new URL(baseUrl).host,
      model,
      reasoningEffort,
      temperature: 0
    },
    modelCatalog: modelInfo,
    evaluationSpec: {
      routingBatchSize: existingCapture?.evaluationSpec?.routingBatchSize ?? routingBatchSize,
      judgeBatchSize,
      specialistExampleIndex: 0,
      rubricVersion: RUBRIC_VERSION,
      passThreshold: 8,
      criteriaMaxScore: 2
    },
    totals: {
      ...totals,
      routingExamples: routingResults.length,
      routingExamplesPassed: routingResults.filter((entry) => entry.passed).length,
      specialistsRun: specialistRuns.length,
      specialistsPassed: judgeResults.filter((entry) => entry.passed).length
    },
    routing: { batches: routingBatches },
    specialists: specialistRuns,
    judging: { batches: judgeBatches }
  }

  const output = resolve(ROOT, outputArgument)
  mkdirSync(dirname(output), { recursive: true })
  writeFileSync(output, `${JSON.stringify(capture, null, 2)}\n`, 'utf8')
  process.stdout.write(
    `${JSON.stringify(
      {
        output,
        captureId: capture.captureId,
        model,
        reasoningEffort,
        routing: {
          total: capture.totals.routingExamples,
          passed: capture.totals.routingExamplesPassed
        },
        specialists: {
          total: capture.totals.specialistsRun,
          passed: capture.totals.specialistsPassed
        },
        chargedPoints: capture.totals.chargedPoints,
        usage: {
          inputTokens: capture.totals.inputTokens,
          cachedTokens: capture.totals.cachedTokens,
          outputTokens: capture.totals.outputTokens,
          reasoningTokens: capture.totals.reasoningTokens
        }
      },
      null,
      2
    )}\n`
  )
}

main().catch((error) => {
  process.stderr.write(
    `[specialist-eval] failed: ${error instanceof Error ? error.message : String(error)}\n`
  )
  process.exitCode = 1
})
