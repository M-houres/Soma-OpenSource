import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

import { SOMA_SKILL_GROUPS } from '../src/renderer/src/pages/soma/soma-cloud-skills.generated.ts'
import { SOMA_DATABASE_SOURCE_DOMAINS } from '../src/renderer/src/pages/soma/soma-database-source-catalog.ts'
import { presentDatabaseSourceConnector } from '../src/renderer/src/pages/soma/soma-database-source-catalog.ts'
import { SOMA_DATABASE_SOURCES } from '../src/shared/soma-database-sources.generated.ts'
import { SOMA_SKILL_UNIVERSE } from '../src/renderer/src/pages/soma/soma-skill-universe.ts'
import { somaResourceCatalogSchema } from '../src/shared/soma-resource-catalog.ts'
import { checkSomaResourceCatalog } from './check-soma-resource-catalog.mts'

const output = resolve(process.argv[2] ?? 'out/soma-resource-catalog.json')
const issuedAt = new Date().toISOString()
const packageVersion = JSON.parse(readFileSync(resolve('package.json'), 'utf8')) as {
  version?: unknown
}
// Default to the host that produced this snapshot. Refusing an unknown payload on an older client
// is safer than letting it half-understand new fields. Operators can lower this deliberately when
// a content-only change is known to be compatible.
const minHostVersion =
  process.env.SOMA_RESOURCE_CATALOG_MIN_HOST?.trim() ||
  (typeof packageVersion.version === 'string' ? packageVersion.version : undefined)
const catalog = somaResourceCatalogSchema.parse({
  version: issuedAt,
  schemaVersion: 2,
  issuedAt,
  ...(minHostVersion ? { minHostVersion } : {}),
  skillGroups: SOMA_SKILL_GROUPS.map((group) => ({
    id: group.id,
    name: group.name,
    category: group.category,
    skillIds: [...group.skillIds]
  })),
  skillPresentation: SOMA_SKILL_UNIVERSE.map((skill) => ({
    id: skill.id,
    name: skill.name,
    description: skill.description,
    groupId: skill.groupId,
    source: skill.source
  })),
  databaseDomains: SOMA_DATABASE_SOURCE_DOMAINS.map((domain) => ({
    id: domain.id,
    sourceCategoryIds: [...domain.sourceCategoryIds],
    zhLabel: domain.zhLabel,
    enLabel: domain.enLabel,
    zhDescription: domain.zhDescription,
    enDescription: domain.enDescription
  })),
  databases: SOMA_DATABASE_SOURCES.map((source) => ({ ...source })),
  databaseAccess: SOMA_DATABASE_SOURCES.map((source) => {
    const connector = presentDatabaseSourceConnector(source, 'en')
    return {
      databaseId: source.id,
      name: source.name,
      accessState: source.accessState,
      readiness: source.readiness,
      ...(connector ? { connectorId: connector.id } : {}),
      officialHome: source.officialHome,
      license: source.licenseTerms,
      auth: source.authType,
      capabilities: [...source.capabilities]
    }
  })
})

// Fail before a broken snapshot can be signed. A structurally valid but inconsistent catalog is
// worse than no catalog: clients silently fall back and operators believe the publish worked.
const check = checkSomaResourceCatalog(catalog)
if (check.errors.length > 0) {
  for (const error of check.errors) console.error(`[soma-resource-catalog] ${error}`)
  throw new Error('Resource catalog consistency check failed')
}
for (const warning of check.warnings) console.warn(`[soma-resource-catalog] ${warning}`)

mkdirSync(dirname(output), { recursive: true })
writeFileSync(output, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8')
console.log(
  `[soma-resource-catalog] ${output} (${catalog.skillGroups?.length ?? 0} groups, ${catalog.databases?.length ?? 0} databases)`
)
