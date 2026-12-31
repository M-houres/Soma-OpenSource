/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { createPackageWithOptions, listPackage } from '@electron/asar'
import { readdir, rm, stat } from 'node:fs/promises'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const source = join(root, 'out/standalone')
const destinationDirectory = join(root, 'out/desktop-backend')
const destination = join(destinationDirectory, 'backend.asar')

// Pack the compiled backend and its ordinary Node dependency tree into one immutable archive.
// Keeping JavaScript in the archive removes thousands of tiny installer writes, while native
// libraries and executable helpers remain beside it so Windows can load and sign them normally.
await rm(destinationDirectory, { recursive: true, force: true })
await createPackageWithOptions(source, destination, {
  dot: true,
  unpack: '**/*.{node,dll,exe,wasm,dylib,so,so.*}',
  unpackDir: 'node_modules/@aipoch/credential-identity-probe-native'
})

const archive = await stat(destination)
if (!archive.isFile() || archive.size === 0)
  throw new Error('Desktop backend archive was not created.')

const entries = new Set(listPackage(destination).map((entry) => entry.replaceAll('\\', '/')))
const seedPackageNames = (
  await readdir(join(source, 'resources/specialists/seed-packages'))
).filter((name) => name.endsWith('.zip'))
const required = [
  '/out/backend/index.cjs',
  '/cli.mjs',
  '/node_modules/@aipoch/agent-harness/dist/index.js',
  '/node_modules/@aipoch/providers/dist/protocol.js',
  '/node_modules/js-tiktoken/dist/lite.cjs',
  '/node_modules/js-tiktoken/dist/ranks/o200k_base.cjs',
  '/resources/specialists/builtin-registry.json',
  '/resources/specialists/manifest.json',
  '/resources/specialists/seed-catalog.json',
  ...seedPackageNames.flatMap((name) => [
    `/resources/specialists/seed-packages/${name}`,
    `/resources/specialists/seed-packages/${name.replace(/\.zip$/u, '.release.json')}`
  ])
]
const missing = required.filter((entry) => !entries.has(entry))
if (missing.length > 0)
  throw new Error(`Desktop backend archive is missing required entries:\n${missing.join('\n')}`)
console.log(`[desktop-backend] packaged ${archive.size} bytes into ${destination}`)
