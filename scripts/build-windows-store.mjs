import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { basename, dirname, join, resolve } from 'node:path'

import { nativeFiles, root, sourceFingerprint, spec } from './native-components.mjs'

const target = 'win32-x64'
const output = resolve(root, process.env.SOMA_STORE_OUTPUT_DIR || 'dist-store')
const nativeCatalog = join(root, 'out/store-native-components-lock.json')
const npmCli = process.env.npm_execpath
const require = createRequire(import.meta.url)
const electronViteCli = join(root, 'node_modules/electron-vite/bin/electron-vite.js')

const requireResolved = (request) => {
  try {
    return require.resolve(request)
  } catch (error) {
    throw new Error(`Cannot resolve ${request}: ${error.message}`)
  }
}

// Electron Builder needs the absolute CLI entry point. Resolve it before changing the child
// environment so failures identify the local installation rather than a PATH mismatch.
const electronBuilderCli = requireResolved('electron-builder/out/cli/cli.js')

const run = (command, args) => {
  const result = spawnSync(command, args, {
    cwd: root,
    env: process.env,
    stdio: 'inherit'
  })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`${command} exited with status ${result.status}`)
}

const runNpm = (args) => {
  if (!npmCli) throw new Error('npm_execpath is unavailable; run this command through npm')
  run(process.execPath, [npmCli, ...args])
}

const readStoreInputs = () => {
  const allowPoc = process.env.SOMA_STORE_ALLOW_POC_IDENTITY === '1'
  const value = (name, fallback) => {
    const configured = process.env[name]?.trim()
    if (configured) return configured
    if (allowPoc) return fallback
    throw new Error(`${name} is required for a Microsoft Store package`)
  }

  const identityName = value('SOMA_STORE_IDENTITY_NAME', 'top.restin.soma.storepoc')
  const publisher = value('SOMA_STORE_PUBLISHER', 'CN=Soma Store POC')
  const publisherDisplayName = value('SOMA_STORE_PUBLISHER_DISPLAY_NAME', 'Soma Store POC')

  if (!/^[A-Za-z0-9.-]{3,50}$/.test(identityName))
    throw new Error('SOMA_STORE_IDENTITY_NAME must be 3-50 ASCII letters, digits, dots, or dashes')
  if (!publisher.startsWith('CN=') || publisher.length <= 3)
    throw new Error('SOMA_STORE_PUBLISHER must be the Partner Center distinguished name')
  if (!publisherDisplayName) throw new Error('SOMA_STORE_PUBLISHER_DISPLAY_NAME must not be empty')

  return { identityName, publisher, publisherDisplayName }
}

const createCurrentNativeCatalog = async () => {
  const files = []
  for (const file of nativeFiles(target)) {
    const path = join(root, 'packages', file.package, 'build/Release', file.name)
    if (!existsSync(path))
      throw new Error(
        `Missing ${path}. Build native components with Node ${spec.node} before creating a Store package.`
      )
    const bytes = await readFile(path)
    const sha256 = createHash('sha256').update(bytes).digest('hex')
    files.push({
      ...file,
      sha256,
      size: bytes.length,
      url: `${spec.cdn}/${target}/${sha256}/${file.name}`
    })
  }

  const release = {
    schema: 1,
    target,
    source: await sourceFingerprint(),
    node: spec.node,
    signing: 'unsigned',
    files
  }
  await mkdir(dirname(nativeCatalog), { recursive: true })
  await writeFile(nativeCatalog, JSON.stringify({ [target]: release }, null, 2) + '\n')
  return release
}

const packageVersion = JSON.parse(await readFile(join(root, 'package.json'), 'utf8')).version
if (!/^\d+\.\d+\.\d+$/.test(packageVersion))
  throw new Error(
    `Microsoft Store packages require a stable x.y.z version, received ${packageVersion}`
  )
const storeVersion = JSON.parse(
  await readFile(join(root, 'store/version.json'), 'utf8')
).packageVersion
if (!/^(0|[1-9]\d{0,4})(\.(0|[1-9]\d{0,4})){3}$/.test(storeVersion ?? ''))
  throw new Error('store/version.json packageVersion must be a four-part Microsoft Store version')
if (process.platform !== 'win32')
  throw new Error('Microsoft Store package candidates must be built on Windows')
if (process.arch !== 'x64') throw new Error('This Store build currently supports Windows x64 only')

const store = readStoreInputs()
await mkdir(output, { recursive: true })
const staleCandidates = (await readdir(output, { withFileTypes: true })).filter(
  (entry) =>
    entry.isFile() &&
    (entry.name.toLowerCase().endsWith('.appx') ||
      entry.name.toLowerCase().endsWith('.appx.sha256'))
)
await Promise.all(staleCandidates.map((entry) => unlink(join(output, entry.name))))

const nativeRelease = await createCurrentNativeCatalog()
process.env.SOMA_STORE_BUILD = '1'
process.env.SOMA_STORE_PACKAGE_VERSION = storeVersion
process.env.SOMA_NATIVE_COMPONENTS_CATALOG = nativeCatalog

if (process.env.SOMA_STORE_SKIP_APP_BUILD !== '1') {
  runNpm(['run', 'build:packages', '--', '--clean'])
  runNpm(['run', 'generate:soma-skill-index'])
  runNpm(['run', 'build:backend:compiled'])
  runNpm(['run', 'build:web:compiled'])
  runNpm(['run', 'stage:backend:desktop'])
  if (!existsSync(electronViteCli)) throw new Error(`Missing Electron Vite CLI: ${electronViteCli}`)
  run(process.execPath, [electronViteCli, 'build'])
  runNpm(['run', 'prune:specialist-seeds'])
}

run(process.execPath, [join(root, 'scripts/generate-appx-assets.mjs')])

const env = {
  ...process.env,
  // The legacy Windows SDK tools fail activation-context resolution under the default deep
  // AppData cache path on some hosts. A short Store-only cache path keeps makeappx runnable.
  ELECTRON_BUILDER_CACHE: process.env.ELECTRON_BUILDER_CACHE || 'C:\\eb-cache',
  SOMA_STORE_BUILD: '1',
  SOMA_STORE_PACKAGE_VERSION: storeVersion,
  SOMA_NATIVE_COMPONENTS_CATALOG: nativeCatalog
}
const args = [
  electronBuilderCli,
  '--win',
  'appx',
  '--x64',
  '--publish',
  'never',
  '--config',
  join(root, 'electron-builder.store.yml'),
  `--config.directories.output=${output}`,
  `--config.appx.identityName=${store.identityName}`,
  `--config.appx.publisher=${store.publisher}`,
  `--config.appx.publisherDisplayName=${store.publisherDisplayName}`
]

const result = spawnSync(process.execPath, args, {
  cwd: root,
  env,
  stdio: 'inherit'
})
if (result.error) throw result.error
if (result.status !== 0) throw new Error(`electron-builder exited with status ${result.status}`)

const candidates = (await readdir(output, { withFileTypes: true }))
  .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.appx'))
  .map((entry) => join(output, entry.name))
if (candidates.length !== 1)
  throw new Error(`Expected one Store package in ${output}, found ${candidates.length}`)

const storeMarketingVersion = storeVersion.split('.').slice(0, 3).join('.')
const finalPackage = join(output, `Soma-${storeMarketingVersion}-win-x64.appx`)
if (candidates[0] !== finalPackage) await rename(candidates[0], finalPackage)
const finalBytes = await readFile(finalPackage)
await writeFile(
  `${finalPackage}.sha256`,
  `${createHash('sha256').update(finalBytes).digest('hex')}  ${basename(finalPackage)}\n`
)

console.log(
  JSON.stringify(
    {
      output,
      productVersion: packageVersion,
      packageVersion: storeVersion,
      package: finalPackage,
      identityName: store.identityName,
      publisher: store.publisher,
      nativeSource: nativeRelease.source
    },
    null,
    2
  )
)
