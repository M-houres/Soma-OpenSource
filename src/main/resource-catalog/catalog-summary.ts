import allSkillsDocument from '../../../resources/cloud-skills/all-skills.json'
import {
  buildBundledResourceCatalog,
  type BundledResourceStatusContext
} from './bundled-resource-catalog'
import type { SomaResourceEntry } from './recommendation-service'

type BundledSkillTotals = Readonly<{
  canonical: number
  localLibrary: number
  cloudPackages: number
  preinstalled: number
  groups: number
}>

type BundledSkillEntry = Readonly<{
  source: string
  preinstalled?: boolean
  groupId?: string
}>

export type SomaResourceCatalogSummary = Readonly<{
  skills: Readonly<{
    canonical: number
    somaOfficial: number
    cloudPackages: number
    preinstalled: number
    groups: number
    installed: number
    enabled?: number
  }>
  connectors: Readonly<{
    discoverable: number
    connected: number
  }>
  databases: Readonly<{
    discoverable: number
  }>
  specialists: Readonly<{
    discoverable: number
    preinstalled: number
  }>
}>

export type SomaResourceDeviceInventory = Readonly<{
  installed: number
  enabled: number
}>

const bundledSkillDocument = allSkillsDocument as unknown as {
  totals: BundledSkillTotals
  skills: readonly BundledSkillEntry[]
}
const bundledSkillTotals = bundledSkillDocument.totals
if (bundledSkillDocument.skills.length !== bundledSkillTotals.canonical) {
  throw new Error('Soma Skill catalog totals do not match the generated Skill entries.')
}
if (
  bundledSkillTotals.localLibrary + bundledSkillTotals.cloudPackages !==
  bundledSkillTotals.canonical
) {
  throw new Error('Soma Skill catalog source totals do not add up to the canonical total.')
}
const somaOfficialSkills = bundledSkillDocument.skills.filter(
  (skill) => skill.source === 'soma-local'
).length
const cloudSkills = bundledSkillDocument.skills.filter(
  (skill) => skill.source === 'soma-import'
).length
const preinstalledSkills = bundledSkillDocument.skills.filter(
  (skill) => skill.preinstalled === true
).length
const skillGroups = new Set(
  bundledSkillDocument.skills.flatMap((skill) => (skill.groupId ? [skill.groupId] : []))
).size
if (
  somaOfficialSkills !== bundledSkillTotals.localLibrary ||
  cloudSkills !== bundledSkillTotals.cloudPackages ||
  preinstalledSkills !== bundledSkillTotals.preinstalled ||
  skillGroups !== bundledSkillTotals.groups
) {
  throw new Error('Soma Skill catalog generated summary does not match its entries.')
}

const formatCount = (value: number): string => value.toLocaleString('en-US')

export const summarizeSomaResourceCatalog = (
  entries: readonly SomaResourceEntry[] = buildBundledResourceCatalog(),
  device?: SomaResourceDeviceInventory
): SomaResourceCatalogSummary => ({
  skills: {
    canonical: bundledSkillDocument.skills.length,
    somaOfficial: somaOfficialSkills,
    cloudPackages: cloudSkills,
    preinstalled: preinstalledSkills,
    groups: skillGroups,
    installed:
      device?.installed ??
      entries.filter((entry) => entry.type === 'skill' && entry.status === 'installed').length,
    ...(device ? { enabled: device.enabled } : {})
  },
  connectors: {
    discoverable: entries.filter((entry) => entry.type === 'connector').length,
    connected: entries.filter((entry) => entry.type === 'connector' && entry.status === 'connected')
      .length
  },
  databases: {
    discoverable: entries.filter((entry) => entry.type === 'database').length
  },
  specialists: {
    discoverable: entries.filter((entry) => entry.type === 'expert').length,
    preinstalled: entries.filter((entry) => entry.type === 'expert' && entry.preinstalled === true)
      .length
  }
})

export const bundledSomaResourceCatalogSummary = (
  context?: BundledResourceStatusContext,
  device?: SomaResourceDeviceInventory
): SomaResourceCatalogSummary =>
  summarizeSomaResourceCatalog(buildBundledResourceCatalog(context), device)

export const formatSomaResourceCatalogSystemPrompt = (
  summary: SomaResourceCatalogSummary,
  device?: SomaResourceDeviceInventory
): string =>
  [
    '<soma_resource_catalog_state>',
    `Soma's cloud skill catalog has ${formatCount(summary.skills.canonical)} canonical Skills: ` +
      `${formatCount(summary.skills.somaOfficial)} Soma official entries, ` +
      `${formatCount(summary.skills.cloudPackages)} cloud extension packages, and ` +
      `${formatCount(summary.skills.preinstalled)} marked preinstalled, across ` +
      `${formatCount(summary.skills.groups)} research groups.`,
    device
      ? `On this device, ${formatCount(device.installed)} Skills are installed and ` +
        `${formatCount(device.enabled)} are enabled and callable in this Session.`
      : 'The installed and enabled Skill counts for this device are currently unavailable.',
    `The catalog also contains ${formatCount(summary.connectors.discoverable)} built-in Connectors, ` +
      `${formatCount(summary.databases.discoverable)} research data sources, and ` +
      `${formatCount(summary.specialists.discoverable)} Specialists, including ` +
      `${formatCount(summary.specialists.preinstalled)} preinstalled Specialists.`,
    'These are catalog totals. Catalog entries are not all installed, connected, or usable in the current Session.',
    'When the user asks how many Skills, Connectors, Specialists, or research data sources Soma has, answer directly from these totals and distinguish the product catalog from this device/Session status.',
    'For current names, availability, or details, use search_resources when it is available. For a refreshed authoritative inventory, call search_resources without a query. Never count or inventory Soma resources by scanning host files or running shell commands.',
    '</soma_resource_catalog_state>'
  ].join('\n')
