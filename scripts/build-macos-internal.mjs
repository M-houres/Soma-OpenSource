// Build an ad-hoc signed macOS installer for local internal acceptance only.
//
// The official macOS path requires a Developer ID certificate, notarization and a signed native
// component catalog. This script exists so a Mac can produce a runnable package before the Apple
// account is ready. It builds native components from the current source (including the Soma identity
// whitelist fix), records them as unsigned in a separate catalog, ad-hoc signs the app, and marks the
// output as non-release-eligible. Gatekeeper will require a manual open on first launch.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { spec } from './native-components.mjs'

const root = resolve(import.meta.dirname, '..')
const outputDirectory = join(root, 'dist-internal')
const nativeOutput = join(root, 'out/internal-native-components')
const internalCatalogPath = join(root, 'out/internal/native-components.json')

function fail(message) {
  throw new Error(`[internal-mac] ${message}`)
}

function sha256(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}

export function macTarget(platform = process.platform, arch = process.arch) {
  if (platform !== 'darwin') fail(`internal macOS builds must run on macOS (got ${platform})`)
  if (arch !== 'arm64' && arch !== 'x64') fail(`unsupported macOS architecture: ${arch}`)
  return `darwin-${arch}`
}

function run(command, args, env) {
  console.log(`[internal-mac] ${command} ${args.join(' ')}`)
  const result = spawnSync(command, args, { cwd: root, env, stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0)
    fail(`${command} ${args.join(' ')} exited with status ${result.status ?? result.signal}`)
}

function runNode(args, env) {
  run(process.execPath, args, env)
}

// Builds the native helpers on this Mac and records their exact bytes in a catalog that is only
// valid for the explicit internal-unsigned opt-in. The release catalog is never modified.
export async function buildInternalNativeCatalog() {
  const target = macTarget()
  if (process.versions.node !== spec.node)
    fail(
      `native components require Node ${spec.node} (current ${process.versions.node}). ` +
        `Run "nvm use ${spec.node}" before this build.`
    )
  runNode(['scripts/produce-native-components.mjs', 'build'], process.env)
  runNode(['scripts/produce-native-components.mjs', 'collect', nativeOutput], process.env)
  runNode(
    ['scripts/produce-native-components.mjs', 'record', nativeOutput, '--dry-run'],
    process.env
  )

  const release = JSON.parse(readFileSync(join(nativeOutput, 'release.json'), 'utf8'))
  if (release.target !== target || release.signing !== 'unsigned')
    fail(`native catalog is not an unsigned ${target} record`)
  for (const file of release.files) {
    const path = join(nativeOutput, file.name)
    if (!existsSync(path) || statSync(path).size !== file.size || sha256(path) !== file.sha256)
      fail(`local native component does not match its recorded bytes: ${file.name}`)
  }

  mkdirSync(resolve(internalCatalogPath, '..'), { recursive: true })
  writeFileSync(internalCatalogPath, JSON.stringify({ [target]: release }, null, 2) + '\n')
  return release
}

function findAppBundle() {
  for (const name of readdirSync(outputDirectory)) {
    const directory = join(outputDirectory, name)
    if (!statSync(directory).isDirectory()) continue
    const app = join(directory, 'Soma.app')
    if (existsSync(join(app, 'Contents', 'Resources', 'app.asar'))) return app
  }
  fail('electron-builder did not produce Soma.app under dist-internal')
}

export async function buildMacInternal() {
  if (process.env.CI === 'true')
    fail('internal ad-hoc builds are disabled in CI; use the signed release workflow instead')

  const target = macTarget()
  if (existsSync(outputDirectory)) {
    // Only ever clear the dedicated internal directory. Never touch dist/ or a signed candidate.
    rmSync(outputDirectory, { recursive: true, force: true })
  }

  const env = {
    ...process.env,
    NODE_TLS_REJECT_UNAUTHORIZED: '1',
    NODE_OPTIONS: '--max-old-space-size=8192',
    SOMA_INTERNAL_UNSIGNED_BUILD: '1',
    SOMA_NATIVE_COMPONENTS_CATALOG: internalCatalogPath,
    CSC_IDENTITY_AUTO_DISCOVERY: 'false'
  }

  const skipBuild = process.env.SOMA_INTERNAL_SKIP_BUILD === '1'
  let release
  if (skipBuild) {
    release = JSON.parse(readFileSync(internalCatalogPath, 'utf8'))[target]
    if (!release?.files?.length) fail('cannot resume without an internal native catalog')
  } else {
    runNode(['scripts/require-strict-tls.mjs'], env)
    runNode(['node_modules/prisma/build/index.js', 'generate'], env)
    runNode(['scripts/check-prisma-client.mjs'], env)
    runNode(['scripts/build-dev-packages.mjs', '--clean'], env)
    // Build the native bytes after the JS clean so no later step can remove them, then stage those
    // exact local bytes instead of falling back to the older signed CDN catalog.
    release = await buildInternalNativeCatalog()
    const subdir = process.arch === 'arm64' ? 'osx-arm64' : 'osx-64'
    runNode(
      [
        'scripts/fetch-micromamba.mjs',
        subdir,
        join(root, 'resources', 'bin', 'mac', process.arch, 'micromamba')
      ],
      env
    )
    runNode(['scripts/generate-soma-skill-index.mjs'], env)
    runNode(['scripts/native-components.mjs'], env)
    runNode(['scripts/build-backend.mjs'], env)
    runNode(['scripts/stage-node-runtime.mjs'], env)
    runNode(['scripts/generate-web-api-map.mjs'], env)
    runNode(
      [
        '--max-old-space-size=8192',
        'node_modules/vite/bin/vite.js',
        'build',
        '--config',
        'vite.web.config.ts'
      ],
      env
    )
    runNode(['scripts/stage-backend.mjs', '--desktop'], env)
    runNode(['node_modules/electron-vite/bin/electron-vite.js', 'build'], env)
    runNode(['scripts/prune-specialist-seed-packages.mjs'], env)
    runNode(['scripts/stage-build-provenance.mjs'], env)
  }
  runNode(
    [
      'node_modules/electron-builder/cli.js',
      '--mac',
      `--${process.arch}`,
      '--config',
      'electron-builder.internal.yml',
      '--publish',
      'never',
      '-c.mac.identity=null',
      '-c.dmg.sign=false',
      '-c.mac.notarize=false'
    ],
    env
  )

  const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version
  const arch = process.arch
  const dmg = join(outputDirectory, `Soma-${version}-mac-${arch}-internal-unsigned.dmg`)
  const zip = join(outputDirectory, `Soma-${version}-mac-${arch}-internal-unsigned.zip`)
  for (const artifact of [dmg, zip]) {
    if (!existsSync(artifact) || !statSync(artifact).isFile())
      fail(`electron-builder did not produce ${artifact}`)
  }

  const app = findAppBundle()
  const resources = join(app, 'Contents', 'Resources')
  runNode(['scripts/verify-packaged-asar.mjs', join(resources, 'app.asar')], env)
  runNode(['scripts/verify-packaged-resources.mjs', resources], env)

  const manifest = {
    schema: 'soma-internal-adhoc-build/v1',
    version,
    target,
    builtAt: new Date().toISOString(),
    releaseEligible: false,
    blockers: ['MACOS_ADHOC_SIGNED', 'MACOS_NOT_NOTARIZED'],
    nativeCatalog: {
      path: internalCatalogPath,
      source: release.source,
      signing: release.signing
    },
    artifacts: [dmg, zip].map((path) => ({
      name: path.slice(path.lastIndexOf('/') + 1),
      bytes: statSync(path).size,
      sha256: sha256(path)
    }))
  }
  writeFileSync(
    join(outputDirectory, 'internal-build.json'),
    JSON.stringify(manifest, null, 2) + '\n'
  )
  writeFileSync(
    join(outputDirectory, 'INTERNAL-ADHOC.txt'),
    [
      'Soma internal macOS ad-hoc build',
      '',
      `Version: ${version}`,
      `Architecture: ${arch}`,
      'Release eligible: false',
      'Blockers: MACOS_ADHOC_SIGNED, MACOS_NOT_NOTARIZED',
      '',
      'This package is for internal acceptance only. It is not Developer ID signed and not',
      'notarized, so Gatekeeper blocks it on first launch. To open it, right-click Soma.app and',
      'choose Open, or run: xattr -dr com.apple.quarantine /Applications/Soma.app',
      'Do not present it as a signed or generally available release.',
      ''
    ].join('\n')
  )

  console.log(
    `[internal-mac] ready: ${dmg} (${manifest.artifacts[0].bytes} bytes, sha256 ${manifest.artifacts[0].sha256})`
  )
  return manifest
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await buildMacInternal()
}
