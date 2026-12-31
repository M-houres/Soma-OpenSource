import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import sharp from 'sharp'

const REPO_ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..')
const sourceArg = process.argv.find((value) => value.startsWith('--source-dir='))?.slice(13)
const sourceDir = resolve(
  REPO_ROOT,
  sourceArg ?? '.artifacts/audit-r2/website-capture-1.6.1'
)
const outputDir = join(REPO_ROOT, 'website', 'assets', 'screenshots')
const sourceArchiveDir = join(outputDir, '_source')
const defaultNames = ['new-research', 'skills', 'specialists', 'databases']
const namesArg = process.argv.find((value) => value.startsWith('--names='))?.slice(8)
const names = namesArg ? namesArg.split(',').map((name) => name.trim()).filter(Boolean) : defaultNames
const unknownNames = names.filter((name) => !defaultNames.includes(name))
if (unknownNames.length > 0) throw new Error(`Unknown screenshot names: ${unknownNames.join(', ')}`)

mkdirSync(outputDir, { recursive: true })
mkdirSync(sourceArchiveDir, { recursive: true })

const manifest = []
for (const name of names) {
  const source = join(sourceDir, `${name}.png`)
  if (!existsSync(source)) throw new Error(`Missing capture: ${source}`)
  const image = sharp(source)
  const metadata = await image.metadata()
  if (!metadata.width || !metadata.height) {
    throw new Error(`Cannot read image dimensions: ${source}`)
  }
  if (metadata.width < 1440) {
    throw new Error(`Expected a product capture at least 1440px wide, received ${metadata.width}px: ${source}`)
  }
  if (Math.abs(metadata.width / metadata.height - 16 / 10) > 0.01) {
    throw new Error(`Expected a 16:10 product capture, received ${metadata.width}x${metadata.height}: ${source}`)
  }

  copyFileSync(source, join(sourceArchiveDir, `${name}.png`))
  await sharp(source)
    .resize({ width: 1440, height: 900, fit: 'cover' })
    .png({ compressionLevel: 9 })
    .toFile(join(outputDir, `${name}.png`))
  await sharp(source).resize({ width: 1440, withoutEnlargement: true }).webp({ quality: 88 }).toFile(
    join(outputDir, `${name}-1440.webp`)
  )
  await sharp(source).resize({ width: 720, withoutEnlargement: true }).webp({ quality: 84 }).toFile(
    join(outputDir, `${name}-720.webp`)
  )
  manifest.push({
    name,
    sourceWidth: metadata.width,
    sourceHeight: metadata.height,
    publishedWidth: 1440,
    publishedHeight: 900
  })
}

writeFileSync(
  join(sourceDir, 'manifest.json'),
  `${JSON.stringify({ capturedFrom: 'Soma 1.6.3 local Electron build', files: manifest }, null, 2)}\n`,
  'utf8'
)

console.log(
  `[website:screenshots] optimized ${manifest.length} product captures: ${manifest
    .map((entry) => `${entry.name} ${entry.sourceWidth}x${entry.sourceHeight} -> 1440x900`)
    .join(', ')}`
)
