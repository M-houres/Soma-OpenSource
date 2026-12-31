// Deterministic provider fixture for the Connector approval matrix. The approval broker, MCP
// routing, Notebook control kernel, and PubMed Connector are production paths.
import { randomUUID } from 'node:crypto'

export const somaConnectorApprovalPrompt = 'Probe the PubMed connector approval policy.'

const emitTool = async (emit, toolCallId, status) => {
  await emit({
    sessionUpdate: status === 'in_progress' ? 'tool_call' : 'tool_call_update',
    toolCallId,
    ...(status === 'in_progress'
      ? {
          title: 'repl_execute',
          kind: 'other',
          status,
          rawInput: { connector: 'pubmed', method: 'search_articles' }
        }
      : { status })
  })
}

export async function runSomaConnectorApprovalProbe(
  sessionId,
  withMcpClient,
  toolResult,
  emit
) {
  const toolCallId = `connector-approval-${randomUUID()}`
  await emitTool(emit, toolCallId, 'in_progress')
  try {
    const execution = toolResult(
      'repl_execute',
      await withMcpClient(sessionId, 'open-science-notebook', async (client) =>
        client.callTool(
          {
            name: 'repl_execute',
            arguments: {
              timeoutMs: 120_000,
              code: [
                'const search = await host.mcp("pubmed", "search_articles", { query: "type 2 diabetes prevalence", max_results: 1 })',
                'if (!search.pmids || search.pmids.length === 0) throw new Error("PubMed returned no PMIDs")',
                'return JSON.stringify({ pmid: search.pmids[0], total_count: search.total_count })'
              ].join('\n')
            }
          },
          undefined,
          { timeout: 120_000 }
        )
      )
    )
    if (execution.status !== 'completed')
      throw new Error(`Connector probe failed: ${JSON.stringify(execution)}`)
    const text = execution.outputs
      ?.map((output) => output?.data?.['text/plain'])
      .find((value) => typeof value === 'string')
    if (!text) throw new Error('Connector probe returned no text output.')
    const evidence = JSON.parse(text)
    if (!/^\d{7,9}$/u.test(String(evidence.pmid)))
      throw new Error(`Connector probe returned an invalid PMID: ${String(evidence.pmid)}`)
    await emitTool(emit, toolCallId, 'completed')
    return {
      reply: `Connector approval probe complete. PMID ${String(evidence.pmid)}; total ${String(evidence.total_count)}.`
    }
  } catch (error) {
    await emitTool(emit, toolCallId, 'failed')
    throw error
  }
}
