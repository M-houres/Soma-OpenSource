import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { loadSiteSettingsPayload } from '../../scripts/apply-site-settings.js'

const tempDirs: string[] = []

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function writePayload(overrides: Record<string, unknown> = {}): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'soma-settings-'))
  tempDirs.push(dir)
  const path = join(dir, 'payload.json')
  const payload = {
    site: {
      siteName: 'Example Site',
      baseUrl: 'https://soma.restin.top',
      downloadUrl: 'https://soma.restin.top/download.html',
      docsUrl: 'https://soma.restin.top/docs.html',
      termsUrl: 'https://soma.restin.top/terms.html',
      privacyUrl: 'https://soma.restin.top/privacy.html',
      maintenanceMode: false,
      maintenanceMessage: '',
      allowedPlatforms: ['windows']
    },
    support: { email: 'support@example.test', responseWindowHours: 24, refundPolicy: 'manual_review' },
    customer_service: {
      email: 'support@example.test',
      wechat: '10000000000',
      qq: null,
      phone: '10000000000',
      workingHours: '工作日 09:00-18:00',
      responseWindowHours: 24,
      helpUrl: 'https://soma.restin.top/docs-troubleshooting.html'
    },
    paid_sales: {
      enabled: false,
      operatorLegalName: 'Example Research Organization',
      operatorRegisteredAddress: '123 Example Street',
      refundPolicyUrl: 'https://soma.restin.top/refund.html',
      privacyRequestUrl: 'https://soma.restin.top/privacy.html#rights',
      disclosureReviewedAt: null,
      disclosureReviewedBy: null
    },
    feature_flags: {
      caseStore: false,
      skillMarketplace: true,
      invitations: true,
      campaigns: true,
      notifications: true,
      scheduledTasks: false,
      remoteSkillUpdates: true,
      computerUse: false,
      trial: true
    },
    ...overrides
  }
  await writeFile(path, JSON.stringify(payload), 'utf8')
  return path
}

describe('apply site settings guardrails', () => {
  it('rejects a payload that would open paid sales', async () => {
    const path = await writePayload({
      paid_sales: {
        enabled: true,
        operatorLegalName: 'Example Research Organization',
        operatorRegisteredAddress: '123 Example Street',
        refundPolicyUrl: 'https://soma.restin.top/refund.html',
        privacyRequestUrl: 'https://soma.restin.top/privacy.html#rights',
        disclosureReviewedAt: '2026-10-29T00:00:00.000Z',
        disclosureReviewedBy: 'reviewer'
      }
    })

    await expect(loadSiteSettingsPayload(path)).rejects.toThrow(
      'paid_sales.enabled must remain false'
    )
  })

  it('allows a reviewed payload to open paid sales when explicitly requested', async () => {
    const path = await writePayload({
      paid_sales: {
        enabled: true,
        operatorLegalName: 'Example Research Organization',
        operatorRegisteredAddress: '123 Example Street',
        refundPolicyUrl: 'https://soma.restin.top/refund.html',
        privacyRequestUrl: 'https://soma.restin.top/privacy.html#rights',
        disclosureReviewedAt: '2026-10-30T00:00:00.000Z',
        disclosureReviewedBy: 'product-owner'
      }
    })

    await expect(loadSiteSettingsPayload(path, { allowPaidSales: true })).resolves.toMatchObject({
      paid_sales: { enabled: true }
    })
  })

  it('still rejects an enabled payload without the legal disclosure review', async () => {
    const path = await writePayload({
      paid_sales: {
        enabled: true,
        operatorLegalName: 'Example Research Organization',
        operatorRegisteredAddress: '123 Example Street',
        refundPolicyUrl: 'https://soma.restin.top/refund.html',
        privacyRequestUrl: 'https://soma.restin.top/privacy.html#rights',
        disclosureReviewedAt: null,
        disclosureReviewedBy: null
      }
    })

    await expect(loadSiteSettingsPayload(path, { allowPaidSales: true })).rejects.toThrow(
      'disclosureReviewedAt is required'
    )
  })
})
