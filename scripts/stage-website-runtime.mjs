/* eslint-disable @typescript-eslint/explicit-function-return-type */
// Publishes the multi-version runtime bundle that ships OUTSIDE the Windows installer. The installer
// carries only the default Python pack, so every other pack (alternate Python versions and R) is
// fetched from `<runtimeCdnBaseUrl>/runtime-bundle/<envVersion>/<subdir>/<file>` at first use. This
// script mirrors the staged bundle from resources/default-envs into .artifacts/runtime-bundle, which is
// the exact tree an operator uploads to the origin under /open-science, and verifies every pack
// against the manifest.
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const sha256 = (path) => {
  const hash = createHash('sha256')
  hash.update(readFileSync(path))
  return hash.digest('hex')
}

const parseArgs = (argv) => {
  const options = { check: false }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--check') options.check = true
    else throw new Error(`Unknown argument: ${arg}`)
  }
  return options
}

const main = () => {
  const options = parseArgs(process.argv.slice(2))
  const root = process.cwd()
  const sourceDir = join(root, 'resources', 'default-envs')
  const sourceManifestPath = join(sourceDir, 'manifest.json')
  if (!existsSync(sourceManifestPath)) {
    throw new Error(
      `Missing ${sourceManifestPath}. Stage the runtime bundle first: npm run stage-default-envs`
    )
  }
  const manifest = JSON.parse(readFileSync(sourceManifestPath, 'utf8'))
  if (
    manifest.schema !== 1 ||
    typeof manifest.envVersion !== 'number' ||
    typeof manifest.subdir !== 'string'
  ) {
    throw new Error(`Unsupported runtime manifest: ${sourceManifestPath}`)
  }
  const outputDir = join(
    root,
    '.artifacts',
    'runtime-bundle',
    String(manifest.envVersion),
    manifest.subdir
  )
  if (!options.check) mkdirSync(outputDir, { recursive: true })

  const entries = Object.entries(manifest.packs ?? {})
  if (entries.length === 0) throw new Error('Runtime manifest declares no packs')
  for (const [packId, pack] of entries) {
    const source = join(sourceDir, pack.file)
    const destination = join(outputDir, pack.file)
    if (!existsSync(source)) throw new Error(`Missing staged pack for ${packId}: ${source}`)
    if (!options.check) copyFileSync(source, destination)
    if (!existsSync(destination)) throw new Error(`Runtime pack was not published: ${destination}`)
    const size = statSync(destination).size
    if (size !== pack.size) {
      throw new Error(`${packId} size mismatch: manifest ${pack.size}, file ${size}`)
    }
    const digest = sha256(destination)
    if (digest.toLowerCase() !== String(pack.sha256).toLowerCase()) {
      throw new Error(`${packId} sha256 mismatch: manifest ${pack.sha256}, file ${digest}`)
    }
  }
  if (!options.check) copyFileSync(sourceManifestPath, join(outputDir, 'manifest.json'))
  const publishedManifest = join(outputDir, 'manifest.json')
  if (!existsSync(publishedManifest)) {
    throw new Error(`Runtime manifest was not published: ${publishedManifest}`)
  }
  console.log(
    `[stage-website-runtime] ${options.check ? 'verified' : 'published'} ` +
      `${entries.length} packs for envVersion ${manifest.envVersion} (${manifest.subdir}) into ${outputDir}`
  )
}

main()