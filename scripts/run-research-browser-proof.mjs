import { spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { build } from 'esbuild'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const artifactRoot = join(root, '.artifacts', 'research-browser-proof')
const mainPath = join(artifactRoot, 'main.cjs')
const outputRoot = resolve(
  process.env.SOMA_RESEARCH_BROWSER_PROOF_OUTPUT ?? join(artifactRoot, 'run')
)
const electronPath = createRequire(import.meta.url)('electron')

await mkdir(artifactRoot, { recursive: true })
await mkdir(outputRoot, { recursive: true })
await build({
  entryPoints: [join(root, 'scripts', 'research-browser-proof.ts')],
  outfile: mainPath,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  external: ['electron'],
  sourcemap: 'inline',
  logLevel: 'warning'
})

const child = spawn(electronPath, [mainPath], {
  cwd: root,
  env: {
    ...process.env,
    ELECTRON_DISABLE_SECURITY_WARNINGS: 'true',
    SOMA_RESEARCH_BROWSER_PROOF_OUTPUT: outputRoot,
    SOMA_RESEARCH_BROWSER_PROOF_USER_DATA: join(outputRoot, 'electron-user-data')
  },
  stdio: ['ignore', 'pipe', 'pipe'],
  windowsHide: true
})

child.stdout.on('data', (chunk) => process.stdout.write(chunk))
child.stderr.on('data', (chunk) => process.stderr.write(chunk))

const timeout = setTimeout(() => {
  child.kill()
  process.stderr.write('Research Browser proof timed out after 10 minutes.\n')
  process.exitCode = 1
}, 10 * 60 * 1000)

child.on('exit', (code) => {
  clearTimeout(timeout)
  process.exitCode = code ?? 1
})
