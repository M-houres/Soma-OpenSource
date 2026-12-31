import { windowsSigningBuildDefines } from './windows-signing-policy.mjs'
/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { assertBackendImports } from './backend-dependencies.mjs'
import { context } from 'esbuild'
import { fileURLToPath } from 'node:url'
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { createHash } from 'node:crypto'
import { wsl2BuildDefines } from './wsl2-build-flags.mjs'

// `out/backend` is owned by this builder. A standalone package staged over it (for example by
// copying `out/standalone` into `out/backend`) puts its own node_modules and Prisma Client ahead of
// the worktree's generated client in Node's resolution order. That silently runs a stale schema and
// ships stale dependencies, so reject the layout instead of building through it.
const STANDALONE_STAGING_ENTRIES = ['node_modules', 'resources', 'out', 'package.json', 'cli.mjs']

export async function assertBackendOutputRoot(root) {
  const out = join(root, 'out/backend')
  const stale = []
  for (const entry of STANDALONE_STAGING_ENTRIES) {
    try {
      await stat(join(out, entry))
      stale.push(entry)
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
  }
  if (stale.length === 0) return
  throw new Error(
    [
      `out/backend contains a standalone package staging tree: ${stale.join(', ')}`,
      'That tree shadows the worktree Prisma Client and can run a stale database schema.',
      'Close any running development backend, remove those entries from out/backend, then rebuild.'
    ].join('\n')
  )
}

export async function createBackendBuilder({
  root = resolve(import.meta.dirname, '..'),
  development = false
} = {}) {
  const out = join(root, 'out/backend')
  await assertBackendOutputRoot(root)
  await mkdir(out, { recursive: true })
  const workers = new Map()
  const contexts = new Map()
  let metadata = []
  const buildEntry = async (entry, outfile) => {
    let builder = contexts.get(entry)
    if (!builder) {
      builder = await context({
        absWorkingDir: root,
        entryPoints: [entry],
        outfile,
        bundle: true,
        platform: 'node',
        target: 'node22',
        format: 'cjs',
        packages: 'external',
        metafile: true,
        // Release installers ship compiled JavaScript only. Opt into maps for local diagnosis:
        // SOMA_BUILD_SOURCEMAP=1 npm run build:backend:compiled
        sourcemap: process.env.SOMA_BUILD_SOURCEMAP === '1',
        loader: { '.md': 'text' },
        define: {
          'import.meta.url': '__entryUrl',
          __OPEN_SCIENCE_NATIVE_LOCALE_DIRECTORY__: JSON.stringify('native-locales'),
          ...windowsSigningBuildDefines(process.env),
          ...wsl2BuildDefines(process.platform, development, process.env)
        },
        banner: {
          js: `${entry === join(root, 'src/main/node-entry.ts') ? `(() => { const module = { exports: {} }; ${await readFile(join(root, 'packages/open-science/installation-startup.cjs'), 'utf8')} globalThis[Symbol.for('open-science.installation-bootstrap')] = module.exports.protectInstallationStartup(__filename, process.env.OPEN_SCIENCE_CONFIG_ROOT || 'bootstrap'); })();` : ''}\nconst __entryUrl = require("node:url").pathToFileURL(__filename).href;`
        },
        plugins: [
          {
            name: 'open-science-node-resources',
            setup(plugin) {
              plugin.onResolve({ filter: /^@aipoch\/notebook-network-sandbox$/ }, () => ({
                path: join(root, 'packages/notebook-network-sandbox/src/index.ts')
              }))
              plugin.onResolve({ filter: /\?nodeWorker$/ }, ({ path, resolveDir }) => ({
                path: resolve(resolveDir, path.slice(0, -11) + '.ts'),
                namespace: 'node-worker'
              }))
              plugin.onLoad({ filter: /.*/, namespace: 'node-worker' }, ({ path }) => {
                // Only fixed text and hexadecimal enter the generated JavaScript literal.
                const name = `worker-${createHash('sha256').update(path.slice(root.length)).digest('hex')}.cjs`
                workers.set(path, name)
                return {
                  contents: `import { Worker } from 'node:worker_threads'; import { join } from 'node:path'; export default (options) => new Worker(join(__dirname, '${name}'), options);`,
                  loader: 'js'
                }
              })
              plugin.onResolve({ filter: /\?raw$/ }, ({ path, resolveDir }) => ({
                path: resolve(resolveDir, path.slice(0, -4)),
                namespace: 'raw-resource'
              }))
              plugin.onLoad({ filter: /.*/, namespace: 'raw-resource' }, async ({ path }) => ({
                contents: await readFile(path, 'utf8'),
                loader: 'text',
                watchFiles: [path]
              }))
            }
          }
        ]
      })
      contexts.set(entry, builder)
    }
    const result = await builder.rebuild()
    metadata.push(result.metafile)
  }
  const rebuild = async () => {
    workers.clear()
    metadata = []
    await buildEntry(join(root, 'src/main/node-entry.ts'), join(out, 'index.cjs'))
    for (const [entry, name] of workers) await buildEntry(entry, join(out, name))
    for (const [entry, builder] of contexts) {
      if (entry !== join(root, 'src/main/node-entry.ts') && !workers.has(entry)) {
        await builder.dispose()
        contexts.delete(entry)
      }
    }
    assertBackendImports(
      metadata,
      JSON.parse(await readFile(join(root, 'package.json'), 'utf8')).dependencies
    )
    await mkdir(join(out, 'native-locales'), { recursive: true })
    for (const file of await readdir(join(root, 'src/shared/i18n/locales'))) {
      // Soma ships English in source and Simplified Chinese as its only translated catalog.
      // Historical locale files remain in the repository but are not product artifacts.
      if (file !== 'zh-Hans.json') continue
      const { common, native } = JSON.parse(
        await readFile(join(root, 'src/shared/i18n/locales', file), 'utf8')
      )
      await writeFile(join(out, 'native-locales', file), JSON.stringify({ common, native }))
    }
    await writeFile(join(out, 'dependencies.json'), JSON.stringify(metadata, null, 2))
    return workers.size
  }
  return {
    rebuild,
    dispose: () => Promise.all([...contexts.values()].map((builder) => builder.dispose()))
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const builder = await createBackendBuilder({
    development: process.argv.includes('--development')
  })
  try {
    const workers = await builder.rebuild()
    console.log(`Built Node backend and ${workers} workers without Electron imports.`)
  } finally {
    await builder.dispose()
  }
}
