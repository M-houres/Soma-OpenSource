// M3 provider choice is deterministic, while Connector routing, the Notebook control/data kernels,
// Artifact storage, and persistence are the production paths.
import { randomUUID } from 'node:crypto'

export const somaM3ResearchPrompt = 'Run the M3 evidence and measurements research loop.'

const runTool = async (emit, { title, kind = 'other', rawInput }, operation) => {
  const toolCallId = `m3-${title}-${randomUUID()}`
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

export async function runSomaM3Research(sessionId, prompt, withMcpClient, toolResult, emit) {
  const inputBlock = prompt.match(
    /<open_science_notebook_inputs>\s*([\s\S]*?)\s*<\/open_science_notebook_inputs>/
  )
  const input =
    inputBlock && JSON.parse(inputBlock[1]).find((item) => item.filename === 'measurements.csv')
  if (!input)
    throw new Error('The uploaded measurements did not reach the Agent as a Notebook input.')

  const connectorExecution = await runTool(
    emit,
    {
      title: 'repl_execute',
      rawInput: { query: 'type 2 diabetes prevalence', maxResults: 3 }
    },
    () =>
      withMcpClient(sessionId, 'open-science-notebook', async (client) =>
        toolResult(
          'repl_execute',
          await client.callTool(
            {
              name: 'repl_execute',
              arguments: {
                timeoutMs: 120_000,
                code: [
                  'const fs = require("node:fs")',
                  'const path = require("node:path")',
                  'const search = await host.mcp("pubmed", "search_articles", { query: "type 2 diabetes prevalence", max_results: 3 })',
                  'if (!search.pmids || search.pmids.length === 0) throw new Error("PubMed returned no PMIDs")',
                  'const metadata = await host.mcp("pubmed", "get_article_metadata", { pmids: search.pmids.slice(0, 1) })',
                  'const article = metadata.articles && metadata.articles[0]',
                  'if (!article || !article.title) throw new Error("PubMed returned no article metadata")',
                  'const evidence = {',
                  '  query: "type 2 diabetes prevalence",',
                  '  total_count: search.total_count,',
                  '  pmid: article.identifiers && article.identifiers.pmid,',
                  '  title: article.title,',
                  '  journal: article.journal && article.journal.title,',
                  '  doi: article.identifiers && article.identifiers.doi || null',
                  '}',
                  'const handoff = process.env.OPEN_SCIENCE_HANDOFF_DIR',
                  'if (!handoff) throw new Error("The Notebook handoff directory is unavailable")',
                  'fs.writeFileSync(path.join(handoff, "pubmed-evidence.json"), JSON.stringify(evidence))',
                  'return JSON.stringify(evidence)'
                ].join('\n')
              }
            },
            undefined,
            { timeout: 120_000 }
          )
        )
      )
  )
  if (connectorExecution.status !== 'completed')
    throw new Error('PubMed Connector execution failed: ' + JSON.stringify(connectorExecution))
  const evidenceText = connectorExecution.outputs
    ?.map((output) => output?.data?.['text/plain'])
    .find((value) => typeof value === 'string')
  if (!evidenceText) throw new Error('The PubMed Connector returned no evidence payload.')
  const evidence = JSON.parse(evidenceText)

  const execution = await withMcpClient(sessionId, 'open-science-notebook', async (client) => {
    const { runtimes } = await runTool(
      emit,
      { title: 'list_notebook_runtimes', kind: 'read', rawInput: {} },
      async () =>
        toolResult(
          'list_notebook_runtimes',
          await client.callTool({ name: 'list_notebook_runtimes', arguments: {} })
        )
    )
    const python = runtimes.find(
      (runtime) =>
        runtime.language === 'python' && runtime.source === 'external' && runtime.runnable
    )
    if (!python) throw new Error('The explicitly enabled Python interpreter is unavailable.')
    await runTool(
      emit,
      {
        title: 'notebook_bind_runtime',
        kind: 'other',
        rawInput: { language: 'python', runtimeId: python.runtimeId }
      },
      async () =>
        toolResult(
          'notebook_bind_runtime',
          await client.callTool({
            name: 'notebook_bind_runtime',
            arguments: { language: 'python', runtimeId: python.runtimeId }
          })
        )
    )
    return runTool(
      emit,
      { title: 'notebook_execute', rawInput: { language: 'python', input: input.filename } },
      async () =>
        toolResult(
          'notebook_execute',
          await client.callTool(
            {
              name: 'notebook_execute',
              arguments: {
                language: 'python',
                code: [
                  'import csv, json, os, statistics',
                  'from pathlib import Path',
                  'with open(' +
                    JSON.stringify(input.notebookPath) +
                    ', newline="", encoding="utf-8") as source:',
                  '    measurements = [float(row["value"]) for row in csv.DictReader(source)]',
                  'handoff = os.environ["OPEN_SCIENCE_HANDOFF_DIR"]',
                  'with open(os.path.join(handoff, "pubmed-evidence.json"), encoding="utf-8") as source:',
                  '    evidence = json.load(source)',
                  'report = (',
                  '    "# Research evidence report\\n\\n"',
                  '    f"Samples: {len(measurements)}\\n\\n"',
                  '    f"Mean: {statistics.mean(measurements):.2f}\\n\\n"',
                  '    "## Literature evidence\\n\\n"',
                  '    f"- PubMed PMID: {evidence[\'pmid\']}\\n"',
                  '    f"- Title: {evidence[\'title\']}\\n"',
                  '    f"- Journal: {evidence[\'journal\']}\\n"',
                  "    f\"- DOI: {evidence['doi'] or 'Not indexed'}\\n\"",
                  ')',
                  'Path("research-results.md").write_text(report, encoding="utf-8")',
                  'print(report)'
                ].join('\n')
              }
            },
            undefined,
            { timeout: 90_000 }
          )
        )
    )
  })
  if (execution.status !== 'completed' || !execution.runId)
    throw new Error('Python analysis failed: ' + JSON.stringify(execution))
  const stored = await runTool(
    emit,
    {
      title: 'write_artifact_file',
      rawInput: { filename: 'research-results.md', producerRunId: execution.runId }
    },
    async () =>
      withMcpClient(sessionId, 'open-science-artifacts', async (client) =>
        toolResult(
          'write_artifact_file',
          await client.callTool({
            name: 'write_artifact_file',
            arguments: {
              filename: 'research-results.md',
              mimeType: 'text/markdown',
              source: { kind: 'localPath', path: 'research-results.md' },
              producerRunId: execution.runId
            }
          })
        )
      )
  )
  if (stored.artifact?.producer_run_id !== execution.runId)
    throw new Error('The research report lost its Notebook producer.')
  return {
    reply:
      'Research analysis complete.\n\n' +
      execution.stdout +
      '\n\nPubMed evidence: ' +
      evidence.pmid +
      ' ' +
      evidence.title,
    evidence,
    connectorRunId: connectorExecution.runId,
    notebookRunId: execution.runId,
    artifact: stored.artifact
  }
}
