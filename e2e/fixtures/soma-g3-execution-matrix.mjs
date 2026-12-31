/* eslint-disable @typescript-eslint/explicit-function-return-type */

import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'

export const somaG3NodePrompt = 'Run the Soma G3 Node REPL skill probe.'
export const somaG3FailurePrompt = 'Run the Soma G3 expected Node failure probe.'
export const somaG3RecoveryPrompt = 'Run the Soma G3 Node REPL recovery probe.'
export const somaG3DocumentPrompt = 'Run the Soma G3 document-only skill probe.'
export const somaG3NodeSkillName = 'g3-node-repl-skill'
export const somaG3DocumentSkillName = 'g3-document-only-skill'
export const somaG3NodeDocumentMarker = 'SOMA_G3_NODE_SKILL_DOCUMENT_MARKER_7C5A'
export const somaG3DocumentMarker = 'SOMA_G3_DOCUMENT_ONLY_SKILL_MARKER_3E91'
export const somaG3NodeResultMarker = 'SOMA_G3_NODE_REPL_RESULT_7C5A'
export const somaG3ExpectedFailureMarker = 'SOMA_G3_EXPECTED_REPL_FAILURE'

const emitTool = async (emit, { title, kind = 'other', rawInput }, operation) => {
  const toolCallId = `g3-execution-${title}-${Date.now()}`
  await emit({
    sessionUpdate: 'tool_call',
    toolCallId,
    title,
    kind,
    status: 'in_progress',
    rawInput
  })
  try {
    const result = await operation()
    await emit({ sessionUpdate: 'tool_call_update', toolCallId, status: 'completed' })
    return result
  } catch (error) {
    await emit({ sessionUpdate: 'tool_call_update', toolCallId, status: 'failed' })
    throw error
  }
}

const controlResultValue = (execution) => {
  if (execution?.status !== 'completed') {
    throw new Error(`Node REPL execution failed: ${JSON.stringify(execution)}`)
  }
  const text = execution.outputs
    ?.map((output) => output?.data?.['text/plain'])
    .find((value) => typeof value === 'string')
  if (typeof text !== 'string') {
    throw new Error(`Node REPL returned no display value: ${JSON.stringify(execution)}`)
  }
  return JSON.parse(text)
}

const loadMaterializedSkill = async (skill, marker) => {
  const configHome = process.env.XDG_CONFIG_HOME
  if (!configHome) throw new Error('The isolated OpenCode config root is unavailable.')
  const skillsRoot = join(configHome, 'opencode', 'skills')
  const entries = await readdir(skillsRoot, { withFileTypes: true })
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const document = await readFile(join(skillsRoot, entry.name, 'SKILL.md'), 'utf8').catch(
      () => undefined
    )
    if (!document?.includes(marker)) continue
    const frontmatterName = document.match(/^name:\s*["']?([^"'\r\n]+)["']?\s*$/m)?.[1]?.trim()
    if (frontmatterName !== skill) {
      throw new Error(
        `The materialized Skill marker belonged to ${frontmatterName ?? 'an unnamed Skill'}, not ${skill}.`
      )
    }
    return document
  }
  throw new Error(`The selected Skill was not materialized into the isolated OpenCode config: ${skill}`)
}

export async function runSomaG3ExecutionProbe({
  sessionId,
  prompt,
  withMcpClient,
  toolResult,
  emit
}) {
  if (prompt.includes(somaG3FailurePrompt)) {
    if (!prompt.includes(`Use the following skill(s) for this task: ${somaG3NodeSkillName}.`)) {
      throw new Error('The selected Node Skill name was not routed into the failure probe.')
    }
    const document = await loadMaterializedSkill(
      somaG3NodeSkillName,
      somaG3NodeDocumentMarker
    )
    if (!document.includes(somaG3NodeDocumentMarker)) {
      throw new Error('The failure probe did not receive the selected Node Skill document.')
    }
    const code = `throw new Error(${JSON.stringify(somaG3ExpectedFailureMarker)});`
    const toolCallId = `g3-execution-repl_failure-${Date.now()}`
    await emit({
      sessionUpdate: 'tool_call',
      toolCallId,
      title: 'repl_execute',
      kind: 'other',
      status: 'in_progress',
      rawInput: { code, timeoutMs: 120_000 }
    })
    try {
      await withMcpClient(sessionId, 'open-science-notebook', async (client) => {
        const result = await client.callTool(
          { name: 'repl_execute', arguments: { code, timeoutMs: 120_000 } },
          undefined,
          { timeout: 120_000 }
        )
        const text = result.content
          ?.filter((item) => item.type === 'text')
          .map((item) => item.text)
          .join('\n')
        throw new Error(
          `The expected Node failure was not surfaced. isError=${String(result.isError)} output=${String(text)}`
        )
      })
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      await emit({ sessionUpdate: 'tool_call_update', toolCallId, status: 'failed' })
      if (!detail.includes(somaG3ExpectedFailureMarker)) throw error
      return `Soma G3 expected Node failure surfaced: ${somaG3ExpectedFailureMarker}.`
    }
    throw new Error('The expected Node execution failure completed successfully.')
  }

  if (prompt.includes(somaG3RecoveryPrompt)) {
    if (!prompt.includes(`Use the following skill(s) for this task: ${somaG3NodeSkillName}.`)) {
      throw new Error('The selected Node Skill name was not routed into the recovery probe.')
    }
    const document = await loadMaterializedSkill(
      somaG3NodeSkillName,
      somaG3NodeDocumentMarker
    )
    if (!document.includes(somaG3NodeDocumentMarker)) {
      throw new Error('The recovery probe did not receive the selected Node Skill document.')
    }
    const code = `return { marker: ${JSON.stringify(somaG3NodeResultMarker)}, product: 19 * 23 };`
    const execution = await emitTool(
      emit,
      { title: 'repl_execute', rawInput: { code, timeoutMs: 120_000 } },
      async () =>
        withMcpClient(sessionId, 'open-science-notebook', async (client) =>
          toolResult(
            'repl_execute',
            await client.callTool(
              { name: 'repl_execute', arguments: { code, timeoutMs: 120_000 } },
              undefined,
              { timeout: 120_000 }
            )
          )
        )
    )
    const value = controlResultValue(execution)
    if (value.marker !== somaG3NodeResultMarker || value.product !== 437) {
      throw new Error(`The recovered Node REPL returned an unexpected result: ${JSON.stringify(value)}`)
    }
    return `Soma G3 Node REPL recovery complete: ${value.product}.`
  }

  if (prompt.includes(somaG3NodePrompt)) {
    if (!prompt.includes(`Use the following skill(s) for this task: ${somaG3NodeSkillName}.`)) {
      throw new Error('The selected Node Skill name was not routed into the provider prompt.')
    }
    const document = await loadMaterializedSkill(
      somaG3NodeSkillName,
      somaG3NodeDocumentMarker
    )
    if (!document.includes(somaG3NodeDocumentMarker)) {
      throw new Error('The selected Node Skill document was not returned by load_skill.')
    }
    const code = [
      `return { marker: ${JSON.stringify(somaG3NodeResultMarker)}, product: 19 * 23, node: process.versions.node, electron: Boolean(process.versions.electron) };`
    ].join('\n')
    const execution = await emitTool(
      emit,
      { title: 'repl_execute', rawInput: { code, timeoutMs: 120_000 } },
      async () =>
        withMcpClient(sessionId, 'open-science-notebook', async (client) =>
          toolResult(
            'repl_execute',
            await client.callTool(
              { name: 'repl_execute', arguments: { code, timeoutMs: 120_000 } },
              undefined,
              { timeout: 120_000 }
            )
          )
        )
    )
    const value = controlResultValue(execution)
    if (value.marker !== somaG3NodeResultMarker || value.product !== 437) {
      throw new Error(`Node REPL returned an unexpected result: ${JSON.stringify(value)}`)
    }
    return `Soma G3 Node REPL skill complete: ${value.product}.`
  }

  if (prompt.includes(somaG3DocumentPrompt)) {
    if (
      !prompt.includes(`Use the following skill(s) for this task: ${somaG3DocumentSkillName}.`)
    ) {
      throw new Error('The selected document-only Skill name was not routed into the provider prompt.')
    }
    const document = await loadMaterializedSkill(somaG3DocumentSkillName, somaG3DocumentMarker)
    if (!document.includes(somaG3DocumentMarker)) {
      throw new Error('The selected document-only Skill document was not returned by load_skill.')
    }
    if (document.includes(somaG3NodeDocumentMarker)) {
      throw new Error('The document-only Skill returned the Node Skill document.')
    }
    return 'Soma G3 document-only skill complete: guidance returned without tool execution.'
  }

  return undefined
}
