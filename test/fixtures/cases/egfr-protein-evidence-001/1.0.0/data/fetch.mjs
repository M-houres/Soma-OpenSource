#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import process from 'node:process'

const caseId = 'egfr-protein-evidence-001'
const caseRoot = resolve(process.env.SOMA_CASE_PROJECT_ROOT ?? process.cwd())
const digest = (buffer) => createHash('sha256').update(buffer).digest('hex')
const isMissing = (error) => error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT'

const insideRoot = (root, path) => {
  const relation = relative(root, path)
  return relation && !relation.startsWith('..') && !isAbsolute(relation)
}

const loadLock = async () => {
  const lockPath = join(caseRoot, 'data', 'source-lock.json')
  const lock = JSON.parse(await readFile(lockPath, 'utf8'))
  if (lock.schemaVersion !== 1 || lock.caseId !== caseId) {
    throw new Error('The source lock does not belong to this case.')
  }
  if (!Array.isArray(lock.datasets) || lock.datasets.length !== 6) {
    throw new Error('The EGFR source lock must contain six datasets.')
  }
  return lock
}

const verifyBuffer = (dataset, buffer) => {
  if (buffer.byteLength !== dataset.sizeBytes) {
    throw new Error(`${dataset.id} size mismatch: expected ${dataset.sizeBytes}, received ${buffer.byteLength}.`)
  }
  const actual = digest(buffer)
  if (actual !== dataset.sha256) {
    throw new Error(`${dataset.id} SHA-256 mismatch: expected ${dataset.sha256}, received ${actual}.`)
  }
  return actual
}

const acquire = async (dataset) => {
  const targetPath = resolve(caseRoot, ...dataset.path.split('/'))
  if (!insideRoot(caseRoot, targetPath)) {
    throw new Error(`Refusing to write outside the case root: ${dataset.path}`)
  }
  await mkdir(dirname(targetPath), { recursive: true })
  let existing = null
  try {
    existing = await readFile(targetPath)
  } catch (error) {
    if (!isMissing(error)) throw error
  }
  if (existing) {
    verifyBuffer(dataset, existing)
    return { id: dataset.id, mode: 'reused', output: dataset.path, bytes: existing.byteLength, sha256: dataset.sha256 }
  }

  const response = await fetch(dataset.url, {
    redirect: 'follow',
    headers: { 'User-Agent': 'Soma-Case-EGFR/1.0' },
    signal: AbortSignal.timeout(120_000)
  })
  if (!response.ok) throw new Error(`${dataset.id} download failed with HTTP ${response.status}.`)
  const buffer = Buffer.from(await response.arrayBuffer())
  const actual = verifyBuffer(dataset, buffer)
  const temporary = `${targetPath}.${process.pid}.part`
  try {
    await writeFile(temporary, buffer, { flag: 'wx' })
    await rename(temporary, targetPath)
  } finally {
    await rm(temporary, { force: true }).catch(() => undefined)
  }
  return { id: dataset.id, mode: 'downloaded', output: dataset.path, bytes: buffer.byteLength, sha256: actual }
}

const main = async () => {
  const lock = await loadLock()
  const files = []
  for (const dataset of lock.datasets) files.push(await acquire(dataset))
  process.stdout.write(`${JSON.stringify({ status: 'passed', caseId, files })}\n`)
}

main().catch((error) => {
  process.stderr.write(`${JSON.stringify({ status: 'failed', caseId, message: String(error?.message ?? error) })}\n`)
  process.exitCode = 1
})
