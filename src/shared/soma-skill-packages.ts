import { SOMA_SKILL_PACKAGE_CATALOG, type SomaSkillPackage } from './soma-skill-packages.generated'

const packageByIdentity = new Map<string, SomaSkillPackage>()

for (const skillPackage of [
  SOMA_SKILL_PACKAGE_CATALOG.basePackage,
  ...SOMA_SKILL_PACKAGE_CATALOG.packages
]) {
  for (const identity of [skillPackage.id, ...skillPackage.aliases]) {
    packageByIdentity.set(identity.toLowerCase(), skillPackage)
  }
}

/**
 * Resolve a current package id or a pre-1.5 alias to the same generated package.
 * Package aliases are part of the release contract because persisted drafts and
 * older launch links can outlive a package rename.
 */
export const findSomaSkillPackage = (
  idOrAlias: string | null | undefined
): SomaSkillPackage | undefined => {
  const identity = idOrAlias?.trim().toLowerCase()
  return identity ? packageByIdentity.get(identity) : undefined
}

export const canonicalSomaSkillPackageId = (idOrAlias: string): string | undefined =>
  findSomaSkillPackage(idOrAlias)?.id
