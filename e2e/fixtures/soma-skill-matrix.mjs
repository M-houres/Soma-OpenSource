/* eslint-disable @typescript-eslint/explicit-function-return-type */

// The provider is deterministic; Marketplace installation, runtime discovery/binding, Notebook
// execution, run persistence and package resolution are production paths.
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'

export const somaSkillMatrixPrompt = 'Run the Soma Skill execution matrix.'

const runTool = async (emit, { title, kind = 'other', rawInput }, operation) => {
  const toolCallId = `skill-matrix-${title}-${randomUUID()}`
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

const parseMatrix = (prompt) => {
  const match = prompt.match(
    /SOMA_SKILL_MATRIX_JSON_BEGIN\s*([\s\S]*?)\s*SOMA_SKILL_MATRIX_JSON_END/u
  )
  if (!match) throw new Error('The Skill matrix payload was not present in the provider prompt.')
  const payload = JSON.parse(match[1])
  if (!Array.isArray(payload.jobs) || payload.jobs.length === 0) {
    throw new Error('The Skill matrix payload contained no jobs.')
  }
  return payload
}

const notebookExecutionCode = (job, workspaceCwd) => {
  const payload = Buffer.from(
    JSON.stringify({ scriptPath: job.scriptPath, args: job.args, workspaceCwd }),
    'utf8'
  ).toString('base64')
  return [
    `# SOMA_SKILL_MATRIX_JOB:${job.id}`,
    'import base64, contextlib, io, json, os, pathlib, runpy, sys',
    `payload = json.loads(base64.b64decode("${payload}").decode("utf-8"))`,
    'script = pathlib.Path(payload["scriptPath"])',
    'stdout = io.StringIO()',
    'stderr = io.StringIO()',
    'exit_code = 0',
    'error = None',
    'old_argv = sys.argv',
    'old_cwd = os.getcwd()',
    'sys.argv = [str(script), *payload["args"]]',
    'sys.path.insert(0, str(script.parent))',
    'try:',
    '    os.chdir(payload["workspaceCwd"])',
    '    with contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stderr):',
    '        try:',
    '            runpy.run_path(str(script), run_name="__main__")',
    '        except SystemExit as exc:',
    '            exit_code = int(exc.code) if isinstance(exc.code, int) else (0 if exc.code is None else 1)',
    '        except Exception as exc:',
    '            exit_code = 1',
    '            error = f"{type(exc).__name__}: {exc}"',
    'finally:',
    '    os.chdir(old_cwd)',
    '    sys.argv = old_argv',
    '    sys.path.pop(0)',
    'result = {"job_id": ' +
      JSON.stringify(job.id) +
      ', "workspaceCwd": payload["workspaceCwd"], "exit_code": exit_code, "stdout": stdout.getvalue(), "stderr": stderr.getvalue(), "error": error}',
    'print("__SOMA_SKILL_RESULT__" + json.dumps(result, ensure_ascii=False))'
  ].join('\n')
}

const sameInterpreter = (runtime, pythonPath) => {
  if (!pythonPath) return true
  const candidate = runtime.interpreterPath ?? runtime.runtimeId ?? ''
  return process.platform === 'win32'
    ? candidate.toLowerCase() === pythonPath.toLowerCase()
    : candidate === pythonPath
}

export async function runSomaSkillMatrix(
  sessionId,
  prompt,
  workspaceCwd,
  withMcpClient,
  toolResult,
  emit
) {
  const matrix = parseMatrix(prompt)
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
        runtime.language === 'python' &&
        runtime.source === 'external' &&
        runtime.runnable &&
        sameInterpreter(runtime, matrix.pythonPath)
    )
    if (!python) {
      throw new Error(
        `The enabled external Python runtime was unavailable: ${matrix.pythonPath ?? 'any'}`
      )
    }
    await runTool(
      emit,
      {
        title: 'notebook_bind_runtime',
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

    const executions = []
    for (const job of matrix.jobs) {
      if (!job || typeof job.id !== 'string' || typeof job.scriptPath !== 'string') {
        throw new Error('The Skill matrix job was malformed.')
      }
      for (const inputFile of job.inputFiles ?? []) {
        if (!inputFile?.name || basename(inputFile.name) !== inputFile.name) {
          throw new Error(`Unsafe Skill matrix input filename: ${inputFile?.name ?? 'missing'}`)
        }
        const target = join(workspaceCwd, inputFile.name)
        await mkdir(dirname(target), { recursive: true })
        await writeFile(target, inputFile.content, 'utf8')
      }
      const result = await runTool(
        emit,
        {
          title: 'notebook_execute',
          rawInput: {
            language: 'python',
            skill: job.id,
            scriptPath: job.scriptPath
          }
        },
        async () =>
          toolResult(
            'notebook_execute',
            await client.callTool(
              {
                name: 'notebook_execute',
                arguments: {
                  language: 'python',
                  code: notebookExecutionCode(job, workspaceCwd)
                }
              },
              undefined,
              { timeout: 300_000 }
            )
          )
      )
      const stdout =
        typeof result.stdout === 'string'
          ? result.stdout
          : typeof result.text?.stdout === 'string'
            ? result.text.stdout
            : ''
      const marker = '__SOMA_SKILL_RESULT__'
      const markerLine = stdout.split(/\r?\n/u).find((line) => line.startsWith(marker))
      if (!markerLine) {
        throw new Error(`${job.id} Notebook run produced no structured result`)
      }
      const skillResult = JSON.parse(markerLine.slice(marker.length))
      executions.push({
        id: job.id,
        runId: result.runId,
        notebookStatus: result.status,
        runtimeId: python.runtimeId,
        interpreterPath: python.interpreterPath ?? python.runtimeId,
        workspaceCwd,
        ...skillResult
      })
    }
    return {
      runtime: {
        runtimeId: python.runtimeId,
        interpreterPath: python.interpreterPath ?? python.runtimeId
      },
      executions
    }
  })
  return {
    reply: `Skill execution matrix complete. ${execution.executions.length} Skills executed.`,
    ...execution
  }
}
