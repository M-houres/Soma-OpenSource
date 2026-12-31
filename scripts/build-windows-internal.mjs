// Build an unsigned Windows installer for local internal acceptance only.
//
// The official build path stays strict: it requires a signed native catalog and refuses to
// publish unsigned bytes. This script exists so the product can be exercised on a real Windows
// machine without pretending the result is release-eligible. It writes a separate native catalog,
// a separate output directory, and an explicit internal-unsigned manifest.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { sourceFingerprint } from './native-components.mjs'

const root = resolve(import.meta.dirname, '..')
const outputDirectory = join(root, 'dist-internal')
const internalCatalogPath = join(root, 'out/internal/native-components.json')
const target = 'win32-x64'

function fail(message) {
  throw new Error(`[internal-build] ${message}`)
}

function sha256(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}

export function verifyLocalNativeComponents(
  lock = JSON.parse(readFileSync(join(root, 'build/native-components-lock.json'), 'utf8'))
) {
  const release = lock[target]
  if (!release?.files?.length) fail(`release catalog has no ${target} entry`)
  for (const file of release.files) {
    const path = join(root, 'packages', file.package, 'build/Release', file.name)
    if (!existsSync(path) || !statSync(path).isFile())
      fail(
        `missing local native component ${path}. ` +
          'Run the official native component staging step first so internal builds use pinned bytes.'
      )
    if (statSync(path).size !== file.size || sha256(path) !== file.sha256)
      fail(`local native component does not match the pinned release bytes: ${file.name}`)
  }
  return release
}

export async function writeInternalNativeCatalog(lock) {
  const release = verifyLocalNativeComponents(lock)
  // The bytes are the pinned release bytes. Marking the catalog unsigned is deliberately
  // conservative: this local build does not re-attest the producer pipeline or Authenticode.
  const internalRelease = {
    ...release,
    source: await sourceFingerprint(),
    signing: 'unsigned'
  }
  mkdirSync(resolve(internalCatalogPath, '..'), { recursive: true })
  writeFileSync(internalCatalogPath, JSON.stringify({ [target]: internalRelease }, null, 2) + '\n')
  return internalRelease
}

function run(command, args, env) {
  console.log(`[internal-build] ${command} ${args.join(' ')}`)
  const result = spawnSync(command, args, {
    cwd: root,
    env,
    stdio: 'inherit'
  })
  if (result.error) throw result.error
  if (result.status !== 0)
    fail(`${command} ${args.join(' ')} exited with status ${result.status ?? result.signal}`)
}

function runNode(args, env) {
  run(process.execPath, args, env)
}

export async function buildWindowsInternal() {
  if (process.platform !== 'win32' || process.arch !== 'x64')
    fail(`internal Windows builds must run on win32-x64 (got ${process.platform}-${process.arch})`)
  if (process.env.CI === 'true')
    fail('internal unsigned builds are disabled in CI; use the signed release workflow instead')

  const release = await writeInternalNativeCatalog()
  const env = {
    ...process.env,
    NODE_TLS_REJECT_UNAUTHORIZED: '1',
    SOMA_INTERNAL_UNSIGNED_BUILD: '1',
    SOMA_NATIVE_COMPONENTS_CATALOG: internalCatalogPath,
    CSC_IDENTITY_AUTO_DISCOVERY: 'false'
  }

  if (existsSync(outputDirectory)) {
    // Only ever clear the dedicated internal directory. Never touch dist/ or a signed candidate.
    run(
      process.execPath,
      [
        '-e',
        `require('node:fs').rmSync(${JSON.stringify(outputDirectory)}, { recursive: true, force: true })`
      ],
      env
    )
  }

  runNode(['scripts/require-strict-tls.mjs'], env)
  runNode(['node_modules/prisma/build/index.js', 'generate'], env)
  runNode(['scripts/check-prisma-client.mjs'], env)
  runNode(['scripts/build-dev-packages.mjs', '--clean'], env)
  runNode(['scripts/generate-soma-skill-index.mjs'], env)
  runNode(['scripts/build-backend.mjs'], env)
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
  runNode(
    ['node_modules/electron-builder/cli.js', '--win', '--config', 'electron-builder.internal.yml'],
    env
  )

  const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version
  const installer = join(outputDirectory, `Soma-${version}-win-x64-internal-unsigned-setup.exe`)
  const blockmap = `${installer}.blockmap`
  if (!existsSync(installer) || !statSync(installer).isFile())
    fail(`electron-builder did not produce ${installer}`)

  runNode(
    ['scripts/verify-packaged-asar.mjs', join(outputDirectory, 'win-unpacked/resources/app.asar')],
    env
  )
  runNode(
    ['scripts/verify-packaged-resources.mjs', join(outputDirectory, 'win-unpacked/resources')],
    env
  )
  runNode(['scripts/verify-packaged-ui-smoke.mjs', join(outputDirectory, 'win-unpacked')], env)

  const manifest = {
    schema: 'soma-internal-unsigned-build/v1',
    version,
    target,
    builtAt: new Date().toISOString(),
    releaseEligible: false,
    blockers: ['WINDOWS_INSTALLER_UNSIGNED'],
    nativeCatalog: {
      path: internalCatalogPath,
      source: release.source,
      signing: release.signing
    },
    artifact: {
      name: installer.slice(installer.lastIndexOf('\\') + 1),
      bytes: statSync(installer).size,
      sha256: sha256(installer),
      blockmapBytes: statSync(blockmap).size
    }
  }
  writeFileSync(
    join(outputDirectory, 'internal-build.json'),
    JSON.stringify(manifest, null, 2) + '\n'
  )
  writeFileSync(
    join(outputDirectory, 'INTERNAL-UNSIGNED.txt'),
    [
      'Soma internal unsigned Windows build',
      '',
      `Version: ${version}`,
      'Release eligible: false',
      'Blocker: WINDOWS_INSTALLER_UNSIGNED',
      '',
      'This installer is for internal acceptance only. Windows SmartScreen will report an',
      'unknown publisher. Do not present it as a signed or generally available release.',
      ''
    ].join('\n')
  )

  console.log(
    `[internal-build] ready: ${installer} (${manifest.artifact.bytes} bytes, sha256 ${manifest.artifact.sha256})`
  )
  return manifest
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await buildWindowsInternal()
}
