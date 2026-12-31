import { describe, expect, it } from 'vitest'
import { OFFICIAL_SKILL_MARKETPLACE_SOURCE, resolveSkillMarketplaceSource } from './source'

describe('Soma Marketplace source configuration', () => {
  it('uses the official transport when no controlled-build source is configured', () => {
    expect(resolveSkillMarketplaceSource({})).toEqual(OFFICIAL_SKILL_MARKETPLACE_SOURCE)
  })

  it('accepts a complete Soma-owned signed mirror configuration', () => {
    expect(
      resolveSkillMarketplaceSource({
        SOMA_SKILL_MARKETPLACE_BASE_URL: 'https://catalog.soma.example/skills/v1',
        SOMA_SKILL_MARKETPLACE_KEY_ID: 'soma-skills-prod-1',
        SOMA_SKILL_MARKETPLACE_PUBLIC_KEY: 'MCowBQYDK2VwAyEAexample',
        SOMA_SKILL_MARKETPLACE_REPOSITORY: 'soma/research-skills',
        SOMA_SKILL_MARKETPLACE_REF: 'published'
      })
    ).toEqual({
      repository: 'soma/research-skills',
      ref: 'published',
      cdnBaseUrl: 'https://catalog.soma.example/skills/v1/',
      trust: { keyId: 'soma-skills-prod-1', publicKey: 'MCowBQYDK2VwAyEAexample' },
      githubFallback: false
    })
  })

  it('allows an explicit controlled-build GitHub fallback', () => {
    expect(
      resolveSkillMarketplaceSource({
        SOMA_SKILL_MARKETPLACE_BASE_URL: 'https://catalog.soma.example/skills/v1/',
        SOMA_SKILL_MARKETPLACE_KEY_ID: 'soma-skills-prod-1',
        SOMA_SKILL_MARKETPLACE_PUBLIC_KEY: 'MCowBQYDK2VwAyEAexample',
        SOMA_SKILL_MARKETPLACE_REPOSITORY: 'soma/research-skills',
        SOMA_SKILL_MARKETPLACE_REF: 'published',
        SOMA_SKILL_MARKETPLACE_GITHUB_FALLBACK: '1'
      }).githubFallback
    ).toBe(true)
  })

  it.each([
    { SOMA_SKILL_MARKETPLACE_BASE_URL: 'https://catalog.soma.example/' },
    {
      SOMA_SKILL_MARKETPLACE_BASE_URL: 'http://catalog.soma.example/',
      SOMA_SKILL_MARKETPLACE_KEY_ID: 'soma-skills-prod-1',
      SOMA_SKILL_MARKETPLACE_PUBLIC_KEY: 'key'
    }
  ])('fails closed for an incomplete or insecure configuration', (environment) => {
    expect(() => resolveSkillMarketplaceSource(environment)).toThrow()
  })
})
