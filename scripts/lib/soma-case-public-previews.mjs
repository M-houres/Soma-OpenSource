import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { buildSomaData } from '../../website/scripts/lib/soma-data.mjs'

const LIB_DIR = dirname(fileURLToPath(import.meta.url))
export const REPO_ROOT = resolve(LIB_DIR, '..', '..')

// Presentation-only copy for the case store and public website. It deliberately excludes workflow
// commands, local paths, downloaded data and every other runnable asset; those remain
// server-delivered only after a signed-in user claims the case.
export const buildSomaCasePublicPreviews = () => {
  const data = buildSomaData()
  const previews = {}

  for (const item of data.cases) {
    const summaryPath = join(REPO_ROOT, item.root, 'results', 'summary.md')
    const resultSummary = existsSync(summaryPath) ? readFileSync(summaryPath, 'utf8').trim() : ''
    previews[`${item.id}@${item.version}`] = {
      question: item.question,
      dataSources: item.datasets.map((dataset) => ({
        id: dataset.id,
        name: dataset.name,
        provider: dataset.source,
        ...(dataset.accession ? { accession: dataset.accession } : {}),
        ...(dataset.version ? { version: dataset.version } : {}),
        access: 'public',
        fileCount: dataset.files,
        totalBytes: dataset.bytes
      })),
      steps: item.steps.map((step) => ({
        id: step.id,
        title: step.label,
        ...(step.success ? { detail: step.success } : {}),
        ...(step.minutes != null ? { minutes: step.minutes } : {})
      })),
      ...(resultSummary ? { resultSummary } : {}),
      limitations: item.limits,
      ...(item.figures[0]?.label ? { figureLabel: item.figures[0].label } : {}),
      ...(item.verifiedAt && item.verificationMode
        ? {
            verification: {
              verifiedAt: item.verifiedAt,
              mode: item.verificationMode,
              ...(item.runId ? { runId: item.runId } : {})
            }
          }
        : {}),
      counts: {
        steps: item.stepCount,
        datasets: item.datasets.length,
        files: item.dataFileCount,
        bytes: item.downloadBytes,
        outputs: item.outputs
      }
    }
  }

  return previews
}
