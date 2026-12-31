import { z } from 'zod'
import { MAX_UPLOAD_FILE_BYTES } from './uploads'

export const PACKAGE_NOTE_FILENAME = 'introduction.md'
export const PACKAGE_HTML_INTRODUCTION_FILENAME = 'introduction.html'
export const PACKAGE_ATTACHMENT_LIMIT = 50
export const PACKAGE_ATTACHMENT_FILE_LIMIT = 1000
const LEGACY_PACKAGE_ATTACHMENT_FILE_LIMIT = 50
export const PACKAGE_ATTACHMENT_CATEGORY_LIMIT = 50
export const PACKAGE_ATTACHMENT_FOLDER_LEVELS = 4

export const packageIntroductionFormatSchema = z.enum(['md', 'html'])
export type PackageIntroductionFormat = z.infer<typeof packageIntroductionFormatSchema>
export const packageIntroductionFilename = (format: PackageIntroductionFormat): string =>
  format === 'html' ? PACKAGE_HTML_INTRODUCTION_FILENAME : PACKAGE_NOTE_FILENAME
export const packageAttachmentKey = (name: string): string => name.normalize('NFC').toLowerCase()
export const isPackageIntroductionFilename = (name: string): boolean => {
  const key = packageAttachmentKey(name)
  return key === PACKAGE_NOTE_FILENAME || key === PACKAGE_HTML_INTRODUCTION_FILENAME
}

// eslint-disable-next-line no-control-regex
const forbidden = /[<>:"/\\|?*\u0000-\u001f\u007f-\u009f]/gu
const device = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i
const utf8 = new TextEncoder()
const prefixWithin = (text: string, max: number): string => {
  let used = 0
  let result = ''
  for (const character of text) {
    used += utf8.encode(character).length
    if (used > max) break
    result += character
  }
  return result
}

export function safePackageAttachmentName(original: string): string {
  let name =
    original
      .normalize('NFC')
      .replace(forbidden, '_')
      .replace(/[. ]+$/, '')
      .replace(/^\./, '_') || '_'
  if (device.test(name)) name = '_' + name
  if (utf8.encode(name).length > 255) {
    const dot = name.lastIndexOf('.')
    const extension = dot > 0 ? prefixWithin(name.slice(dot), 251) : ''
    name =
      prefixWithin(dot > 0 ? name.slice(0, dot) : name, 255 - utf8.encode(extension).length) +
      extension
  }
  return name.replace(/[. ]+$/, '') || '_'
}

export const isArchivedPackageAttachmentName = (name: string): boolean =>
  safePackageAttachmentName(name) === name &&
  packageAttachmentKey(name) !== 'attachment.json' &&
  (packageAttachmentKey(name) !== PACKAGE_NOTE_FILENAME || name === PACKAGE_NOTE_FILENAME)

const categoryId = z.string().regex(/^cat_[a-zA-Z0-9-]+$/)
const categoryName = z.string().refine(
  (name) =>
    name === name.trim() &&
    [...name].length > 0 &&
    [...name].length <= 64 &&
    // eslint-disable-next-line no-control-regex
    !/[\u0000-\u001f\u007f-\u009f]/u.test(name)
)
const category = z
  .object({
    id: categoryId,
    name: categoryName,
    parentId: categoryId.optional(),
    createdAt: z.string().datetime({ offset: true })
  })
  .strict()
export type PackageAttachmentCategory = z.infer<typeof category>

export const packageResourceKindSchema = z.enum(['skill', 'connector', 'specialist'])
export const packageResourceSchema = z
  .object({
    kind: packageResourceKindSchema,
    id: z.string().min(1).max(512),
    name: z.string().min(1).max(512)
  })
  .strict()
export type PackageResource = z.infer<typeof packageResourceSchema>

export const packageAttachmentCategoryPath = (
  categories: readonly PackageAttachmentCategory[],
  id: string | null | undefined
): PackageAttachmentCategory[] => {
  const path: PackageAttachmentCategory[] = []
  for (let current = id; current && path.length < PACKAGE_ATTACHMENT_FOLDER_LEVELS;) {
    const folder = categories.find((candidate) => candidate.id === current)
    if (!folder) break
    path.unshift(folder)
    current = folder.parentId
  }
  return path
}

const validCategories = (categories: readonly PackageAttachmentCategory[]): boolean =>
  new Set(categories.map(({ id }) => id)).size === categories.length &&
  new Set(
    categories.map(({ name, parentId }) => JSON.stringify([parentId, packageAttachmentKey(name)]))
  ).size === categories.length &&
  categories.every(({ id }) => !packageAttachmentCategoryPath(categories, id)[0]?.parentId)

const attachmentFile = z
  .object({
    id: z.string().regex(/^att_[a-zA-Z0-9-]+$/),
    name: z.string().refine(isArchivedPackageAttachmentName),
    originalName: z.string().min(1),
    categoryId: categoryId.nullable(),
    size: z.number().int().nonnegative().max(MAX_UPLOAD_FILE_BYTES),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    mimeType: z.string().min(1),
    resource: packageResourceSchema.optional(),
    resourceContentSha256: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
    wholeSpecialistPackage: z.literal(true).optional(),
    addedAt: z.string().datetime({ offset: true }),
    updatedAt: z.string().datetime({ offset: true }).optional()
  })
  .strict()
export type PackageAttachmentFile = z.infer<typeof attachmentFile>

export const packageAttachmentIndexSchema = z
  .object({
    schemaVersion: z.literal(1),
    projectId: z.string().min(1),
    sessionId: z.string().min(1),
    revision: z.number().int().positive(),
    introductionFormat: packageIntroductionFormatSchema.optional(),
    categories: z.array(category).max(PACKAGE_ATTACHMENT_CATEGORY_LIMIT).refine(validCategories),
    files: z.array(attachmentFile).max(PACKAGE_ATTACHMENT_FILE_LIMIT + PACKAGE_ATTACHMENT_LIMIT),
    resourceReferences: z.array(packageResourceSchema).max(PACKAGE_ATTACHMENT_LIMIT).optional()
  })
  .strict()
  .refine((index) => {
    const ids = new Set(index.categories.map(({ id }) => id))
    const resourceKeys = [
      ...(index.resourceReferences ?? []).map(({ kind, id }) => `${kind}:${id}`),
      ...index.files.flatMap(({ resource }) =>
        resource ? [`${resource.kind}:${resource.id}`] : []
      )
    ]
    const resourceFiles = index.files.filter((file) => file.resource).length
    const selectedName = packageIntroductionFilename(index.introductionFormat ?? 'md')
    return (
      new Set(resourceKeys).size === resourceKeys.length &&
      resourceFiles <= PACKAGE_ATTACHMENT_LIMIT &&
      index.files.length - resourceFiles <= PACKAGE_ATTACHMENT_FILE_LIMIT &&
      new Set(index.files.map((file) => file.id)).size === index.files.length &&
      new Set(index.files.map((file) => packageAttachmentKey(file.name))).size ===
        index.files.length &&
      index.files.every((file) => {
        if (packageAttachmentKey(file.name) === selectedName && file.name !== selectedName)
          return false
        const introduction = file.name === selectedName || file.name === PACKAGE_NOTE_FILENAME
        return (
          (!file.wholeSpecialistPackage || file.resource?.kind === 'specialist') &&
          (!file.resource || (file.categoryId === null && !introduction)) &&
          (file.categoryId === null || (!introduction && ids.has(file.categoryId)))
        )
      })
    )
  })
export type PackageAttachmentIndex = z.infer<typeof packageAttachmentIndexSchema>

export const getPackageIntroductionFormat = (
  index: PackageAttachmentIndex | null | undefined
): PackageIntroductionFormat => index?.introductionFormat ?? 'md'
export const getPackageIntroduction = (
  index: PackageAttachmentIndex | null | undefined
): PackageAttachmentIndex['files'][number] | undefined =>
  index?.files.find(
    (file) => file.name === packageIntroductionFilename(getPackageIntroductionFormat(index))
  )
export const filterInactivePackageIntroduction = (
  index: PackageAttachmentIndex
): PackageAttachmentIndex => {
  const selectedName = packageIntroductionFilename(getPackageIntroductionFormat(index))
  const files = index.files.filter(
    ({ name }) => !isPackageIntroductionFilename(name) || name === selectedName
  )
  return files.length === index.files.length ? index : { ...index, files }
}
export const hasPackageResources = (index: PackageAttachmentIndex): boolean =>
  Boolean(index.resourceReferences?.length || index.files.some((file) => file.resource))
export const isPackageConnectorArchive = (file: PackageAttachmentIndex['files'][number]): boolean =>
  file.resource?.kind === 'connector' && /\.zip$/i.test(file.originalName)
export const hasPackageConnectorArchives = (index: PackageAttachmentIndex): boolean =>
  index.files.some(isPackageConnectorArchive)
export const hasNestedPackageAttachmentFolders = (index: PackageAttachmentIndex): boolean =>
  index.categories.some(({ parentId }) => Boolean(parentId))
export const hasExtendedPackageAttachmentCapacity = (index: PackageAttachmentIndex): boolean =>
  index.files.filter(({ resource }) => !resource).length > LEGACY_PACKAGE_ATTACHMENT_FILE_LIMIT
