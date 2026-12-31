/* eslint-disable @typescript-eslint/explicit-function-return-type -- standalone catalog importer. */
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { format } from 'prettier'
import sharp from 'sharp'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const sourceDirectory = process.argv[2]

if (!sourceDirectory) {
  console.error(
    'Usage: node scripts/import-soma-database-catalog.mjs <resource-materials-directory>'
  )
  process.exit(1)
}

const catalogPath = path.join(sourceDirectory, 'catalog.json')
const outputDirectory = path.join(root, 'src/renderer/src/assets/soma-database-sources')
const outputModule = path.join(root, 'src/shared/soma-database-sources.generated.ts')
const generateLogos = !process.argv.includes('--skip-logos')

const connectorMapSource = await readFile(
  path.join(root, 'src/shared/soma-database-connector-map.ts'),
  'utf8'
)
const connectorBySlug = new Map()
for (const match of connectorMapSource.matchAll(
  /^\s*(?:'([a-z0-9-]+)'|([a-z0-9-]+))\s*:\s*'([a-z0-9-]+)'\s*,?\s*$/gmu
)) {
  connectorBySlug.set(match[1] ?? match[2], match[3])
}
if (connectorBySlug.size === 0) {
  throw new Error('Could not read any Connector mappings from soma-database-connector-map.ts')
}

const categoryIds = new Map([
  ['临床与人群', 'clinical-population'],
  ['基因组与组学', 'genomics-omics'],
  ['文献与仓储', 'literature-repositories'],
  ['蛋白与结构', 'protein-structure'],
  ['蛋白与通路', 'protein-pathway'],
  ['化学与知识库', 'chemistry-knowledge'],
  ['药物与毒理', 'drug-toxicology'],
  ['影像与神经', 'imaging-neuro'],
  ['临床知识与指南', 'clinical-knowledge']
])

const squareCropFromRight = new Set(['0004', '0005', '0088'])

const icon = (item) =>
  item.identity?.display_name
    ?.trim()
    .match(/[A-Za-z0-9]+/g)
    ?.join('')
    .slice(0, 2)
    .toUpperCase() || 'DB'

const classifyAccess = (item) => {
  const authType = item.governance?.auth_type?.trim() ?? ''
  const dataLevel = item.access?.data_level?.trim() ?? ''
  const readiness = item.development?.connector_readiness ?? ''
  const optionalAccess = /可选|免费API Key|NCBI Key 可选/u.test(authType)
  const paid = /付费|订阅/u.test(`${authType} ${dataLevel}`)
  const approval =
    /申请|审批|DUA|eRA|数据协议|数据使用|研究审批|伦理|NDA|培训|项目申请|机构|credentialing|许可/u.test(
      authType
    ) ||
    /受控|受限/u.test(dataLevel) ||
    readiness === 'APPLICATION_FLOW'
  const credential =
    item.governance?.credential_status === 'required' &&
    (item.governance?.credential_fields?.length ?? 0) > 0 &&
    !optionalAccess
  const account =
    !optionalAccess && /注册|账号|API Key|Bearer|Token|OAuth|credential|邮箱参数/u.test(authType)

  if (paid) return 'paid'
  if (approval) return 'application'
  if (credential || account) return 'login'
  if (readiness === 'NEEDS_ENDPOINT' || readiness === 'NEEDS_RETEST') return 'directory'
  return 'direct'
}

const resolveAccessPath = ({ connectorId, accessState, readiness }) => {
  if (readiness === 'READY_API' && connectorId) return 'connector'
  // A commercial barrier outranks the delivery mechanism: a paid source must never be
  // presented as merely "open the site" or "apply for access".
  if (accessState === 'paid') return 'paid'
  if (readiness === 'BROWSER_FLOW' || readiness === 'READY_FILE') return 'browser'
  if (
    readiness === 'APPLICATION_FLOW' ||
    readiness === 'NEEDS_AUTH' ||
    accessState === 'application'
  ) {
    return 'application'
  }
  return 'directory'
}

const httpUrl = (value) => {
  const candidate = typeof value === 'string' ? value.trim() : ''
  if (!candidate) return undefined
  try {
    const parsed = new URL(candidate)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? candidate : undefined
  } catch {
    return undefined
  }
}

const convertIcon = (input, output) => {
  const command = [
    'Add-Type -AssemblyName System.Drawing;',
    `$icon = New-Object System.Drawing.Icon('${input.replaceAll("'", "''")}', 256, 256);`,
    '$bitmap = $icon.ToBitmap();',
    `$bitmap.Save('${output.replaceAll("'", "''")}', [System.Drawing.Imaging.ImageFormat]::Png);`,
    '$bitmap.Dispose();',
    '$icon.Dispose();'
  ].join(' ')
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], {
    windowsHide: true,
    stdio: 'ignore'
  })
}

const writeSquareWordmarkCrop = async (input, output) => {
  const raster = await sharp(input, { density: 600 }).resize({ width: 1200 }).png().toBuffer()
  const metadata = await sharp(raster).metadata()
  const size = Math.min(metadata.width ?? 0, metadata.height ?? 0)
  if (!metadata.width || !size) throw new Error(`Could not crop logo: ${input}`)
  await sharp(raster)
    .extract({ left: metadata.width - size, top: 0, width: size, height: size })
    .resize(256, 256, {
      fit: 'contain',
      background: { r: 0, g: 0, b: 0, alpha: 0 },
      kernel: 'lanczos3'
    })
    .png({ compressionLevel: 9 })
    .toFile(output)
}

const writeNormalizedRasterLogo = async (input, output) => {
  const prepared = await sharp(input, { density: 600, animated: false })
    .rotate()
    .resize({ width: 640, height: 640, fit: 'inside', withoutEnlargement: false })
    .ensureAlpha()
    .png()
    .toBuffer()
  const { data, info } = await sharp(prepared).raw().toBuffer({ resolveWithObject: true })
  const pixelCount = info.width * info.height
  const cornerOffsets = [
    0,
    (info.width - 1) * 4,
    (info.height - 1) * info.width * 4,
    (pixelCount - 1) * 4
  ]
  const corners = cornerOffsets.map((offset) => ({
    r: data[offset],
    g: data[offset + 1],
    b: data[offset + 2],
    a: data[offset + 3]
  }))
  const transparentBackground = corners.every((corner) => corner.a < 18)
  const whiteBackground = corners.every(
    (corner) => corner.a > 230 && Math.min(corner.r, corner.g, corner.b) > 242
  )
  let minX = info.width
  let minY = info.height
  let maxX = -1
  let maxY = -1
  let visibleCount = 0
  let brightCount = 0
  let luminanceTotal = 0
  if (transparentBackground || whiteBackground) {
    for (let y = 0; y < info.height; y += 1) {
      for (let x = 0; x < info.width; x += 1) {
        const offset = (y * info.width + x) * 4
        const alpha = data[offset + 3]
        const visible = transparentBackground
          ? alpha > 12
          : alpha > 30 && Math.min(data[offset], data[offset + 1], data[offset + 2]) < 248
        if (!visible) continue
        minX = Math.min(minX, x)
        minY = Math.min(minY, y)
        maxX = Math.max(maxX, x)
        maxY = Math.max(maxY, y)
        visibleCount += 1
        const luminance =
          data[offset] * 0.2126 + data[offset + 1] * 0.7152 + data[offset + 2] * 0.0722
        luminanceTotal += luminance
        if (luminance > 228) brightCount += 1
      }
    }
  }
  const hasTrimmedBounds = maxX >= minX && maxY >= minY
  const contentWidth = hasTrimmedBounds ? maxX - minX + 1 : info.width
  const contentHeight = hasTrimmedBounds ? maxY - minY + 1 : info.height
  const hasVisibleContent = visibleCount >= 12
  const darkBackground =
    transparentBackground &&
    visibleCount > 0 &&
    brightCount / visibleCount > 0.72 &&
    luminanceTotal / visibleCount > 220
  let pipeline = sharp(prepared)
  if ((transparentBackground || whiteBackground) && hasTrimmedBounds && hasVisibleContent) {
    pipeline = pipeline.extract({
      left: minX,
      top: minY,
      width: contentWidth,
      height: contentHeight
    })
  }
  await pipeline
    .resize({
      width: 256,
      height: 256,
      fit: 'inside',
      withoutEnlargement: true,
      kernel: 'lanczos3'
    })
    .png({ compressionLevel: 9 })
    .toFile(output)
  const metadata = await sharp(output).metadata()
  const width = metadata.width ?? 0
  const height = metadata.height ?? 0
  return {
    aspect: width && height ? Number((width / height).toFixed(2)) : undefined,
    darkBackground,
    usable: hasVisibleContent && Math.min(width, height) >= 24
  }
}

const catalog = JSON.parse(await readFile(catalogPath, 'utf8'))
if (generateLogos) {
  await mkdir(outputDirectory, { recursive: true })
  for (const file of await readdir(outputDirectory)) {
    if (/\.(?:png|svg|jpe?g|webp)$/iu.test(file)) {
      await unlink(path.join(outputDirectory, file))
    }
  }
}

const entries = []
const imports = []
const accessPathCounts = {}
for (const item of catalog) {
  const id = item.id
  const category = categoryIds.get(item.identity.category)
  if (!category) throw new Error(`Unknown category for ${id}: ${item.identity.category}`)

  const logo = generateLogos ? item.brand?.logo : undefined
  const localFile = logo?.local_file ? path.join(sourceDirectory, logo.local_file) : undefined
  let assetFile
  if (logo?.is_official === true && localFile && existsSync(localFile)) {
    const extension = path.extname(localFile).toLowerCase()
    const variable = `somaDatabaseLogo${id.replace(/\D/g, '')}`
    const output = path.join(outputDirectory, `${id}.png`)
    if (squareCropFromRight.has(id.replace(/\D/g, ''))) {
      assetFile = `${id}.png`
      await writeSquareWordmarkCrop(localFile, output)
    } else if (extension === '.svg') {
      assetFile = `${id}.svg`
      await copyFile(localFile, path.join(outputDirectory, assetFile))
    } else {
      assetFile = `${id}.png`
      let rasterInput = localFile
      if (extension === '.ico') {
        convertIcon(localFile, `${output}.source.png`)
        rasterInput = `${output}.source.png`
      }
      const normalized = await writeNormalizedRasterLogo(rasterInput, output)
      if (!normalized.usable) {
        await unlink(output)
        assetFile = undefined
      }
      if (rasterInput !== localFile) await unlink(rasterInput)
    }
    if (assetFile) {
      imports.push(`import ${variable} from '@/assets/soma-database-sources/${assetFile}'`)
    }
  }

  const accessState = classifyAccess(item)
  const connectorId = connectorBySlug.get(item.slug)
  const accessPath = resolveAccessPath({
    connectorId,
    accessState,
    readiness: item.development.connector_readiness
  })
  const entryUrl = httpUrl(item.access?.official_home) ?? httpUrl(item.access?.official_docs)
  if (!entryUrl) throw new Error(`Missing HTTP(S) entry URL for ${id}: ${item.slug}`)
  accessPathCounts[accessPath] = (accessPathCounts[accessPath] ?? 0) + 1

  entries.push({
    id,
    slug: item.slug,
    name: item.identity.display_name,
    englishName: item.identity.english_name,
    category,
    categoryLabel: item.identity.category,
    resourceType: item.identity.resource_type,
    priority: item.identity.priority,
    accessMode: item.access.access_mode,
    accessState,
    accessPath,
    entryUrl,
    authType: item.governance?.auth_type ?? '',
    adapterRoute: item.access.adapter_route,
    dataLevel: item.access.data_level,
    readiness: item.development.connector_readiness,
    officialHome: item.access.official_home,
    officialDocs: item.access.official_docs,
    capabilities: item.card.capability_plan.map((capability) => capability.label),
    limitations: item.card.limitations,
    officialDescription:
      item.brand?.official_meta_description?.trim() ||
      item.brand?.logo?.official_meta_description?.trim() ||
      '',
    licenseTerms: item.governance?.license_terms?.trim() ?? '',
    rateLimit: item.governance?.rate_limit?.trim() ?? '',
    credentialStatus:
      item.card?.requirements?.credential_status?.trim() ??
      item.governance?.credential_status?.trim() ??
      '',
    userAction: item.card?.requirements?.user_action?.trim() ?? '',
    responseFormats: Array.isArray(item.access?.response_format_list)
      ? item.access.response_format_list
      : String(item.access?.response_formats ?? '')
          .split(/[/、,，]/u)
          .map((value) => value.trim())
          .filter(Boolean),
    dataVolumeHint: item.access?.data_volume_hint?.trim() ?? '',
    tags: item.card.tags,
    summary: item.card.summary_draft,
    monogram: icon(item)
  })
}

// Source logos are intentionally not shipped. Several upstream marks were inaccurate or
// unreadable at card size, so the product uses a deterministic monogram instead.
imports.length = 0
const serializedEntries = JSON.stringify(entries, null, 2)

const moduleSource =
  `${imports.join('\n')}\n\n` +
  `export type SomaDatabaseAccessState = 'direct' | 'login' | 'application' | 'paid' | 'directory'\n\n` +
  `export type SomaDatabaseAccessPath = 'connector' | 'browser' | 'application' | 'paid' | 'directory'\n\n` +
  `export type SomaDatabaseSource = {\n` +
  `  id: string\n  slug: string\n  name: string\n  englishName: string\n  category: string\n  categoryLabel: string\n` +
  `  resourceType: string\n  priority: 'P0' | 'P1' | 'P2'\n  accessMode: string\n  accessState: SomaDatabaseAccessState\n  accessPath: SomaDatabaseAccessPath\n  entryUrl: string\n  authType: string\n  adapterRoute: string\n` +
  `  dataLevel: string\n  readiness: string\n  officialHome: string\n  officialDocs: string | null\n` +
  `  capabilities: readonly string[]\n  limitations: readonly string[]\n` +
  `  officialDescription: string\n  licenseTerms: string\n  rateLimit: string\n` +
  `  credentialStatus: string\n  userAction: string\n  responseFormats: readonly string[]\n` +
  `  dataVolumeHint: string\n  tags: readonly string[]\n` +
  `  summary: string\n  monogram: string\n}\n\n` +
  `export const SOMA_DATABASE_SOURCES: readonly SomaDatabaseSource[] = ${serializedEntries}\n`

const formattedModule = await format(moduleSource, {
  parser: 'typescript',
  singleQuote: true,
  semi: false,
  printWidth: 100,
  trailingComma: 'none'
})

await writeFile(outputModule, formattedModule, 'utf8')
console.log(
  JSON.stringify(
    {
      sources: entries.length,
      connectorMappings: connectorBySlug.size,
      accessPaths: accessPathCounts,
      logos: imports.length,
      outputModule
    },
    null,
    2
  )
)
