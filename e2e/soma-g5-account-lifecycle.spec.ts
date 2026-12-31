import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { expect } from '@playwright/test'

import { test } from './fixtures/electron-app'

test.use({ windowMode: 'normal' })

type SeededAccount = {
  token: string
  expiresAt: string
  accountId: string
  phone: string
  currentDeviceId: string
  otherDeviceId: string
  otherToken: string
}

const sessionFile = process.env.SOMA_E2E_G5_ACCOUNT_FILE ?? '.scratch/g5-account-session.json'

const readSeededAccount = async (): Promise<SeededAccount | undefined> => {
  try {
    const value = JSON.parse(await readFile(sessionFile, 'utf8')) as Partial<SeededAccount>
    for (const field of [
      'token',
      'expiresAt',
      'accountId',
      'phone',
      'currentDeviceId',
      'otherDeviceId',
      'otherToken'
    ] as const) {
      if (typeof value[field] !== 'string' || value[field].length === 0) {
        throw new Error(`The seeded G5 account field "${field}" is malformed.`)
      }
    }
    return value as SeededAccount
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
}

const openAccountDialog = async (page: import('@playwright/test').Page): Promise<void> => {
  const accountButton = page.locator('[data-soma-account-button="true"]')
  await expect(accountButton).toBeVisible({ timeout: 60_000 })
  await accountButton.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible({ timeout: 30_000 })
  await expect(dialog.getByRole('heading', { name: 'Soma account and points' })).toBeVisible()
}

const expectSignedOut = async (page: import('@playwright/test').Page): Promise<void> => {
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('使用手机号登录')).toBeVisible({ timeout: 30_000 })
  const state = await page.evaluate(async () => {
    const status = await window.api.somaCommerce.getStatus()
    const capture = async (operation: () => Promise<unknown>): Promise<string> => {
      try {
        await operation()
        return 'allowed'
      } catch (error) {
        return error instanceof Error ? error.message : String(error)
      }
    }
    return {
      status,
      wallet: await capture(() => window.api.somaCommerce.getWallet()),
      balance: await capture(() => window.api.somaCommerce.getBalanceSummary())
    }
  })
  expect(state.status.authenticated).toBe(false)
  expect(state.status.account).toBeUndefined()
  expect(state.wallet).not.toBe('allowed')
  expect(state.balance).not.toBe('allowed')
}

test('exports, deletes, and clears the real Soma account through the Electron account dialog', async ({
  app
}, testInfo) => {
  const account = await readSeededAccount()
  test.skip(!account, 'Requires the seeded isolated Soma G5 account.')
  const operationsUrl = process.env.SOMA_OPS_URL
  if (!operationsUrl) throw new Error('SOMA_OPS_URL must point to the isolated operations service.')
  if (!account) throw new Error('The seeded G5 account is missing.')
  test.setTimeout(300_000)

  const exportDirectory = await mkdtemp(join(tmpdir(), 'soma-g5-account-export-'))
  const exportPath = join(exportDirectory, 'account-export.json')
  try {
    await app.completeOnboarding()
    await app.writeSomaCommerceSession(account)
    let page = await app.restart()

    await openAccountDialog(page)
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByText(account.phone, { exact: true })).toBeVisible({
      timeout: 30_000
    })
    await expect(dialog.getByText('Windows · Soma 1.0.0', { exact: true })).toBeVisible({
      timeout: 30_000
    })
    await expect(dialog.getByText('Windows · Soma 0.9.0', { exact: true })).toBeVisible()
    await expect(dialog.getByText('1 个活动会话')).toHaveCount(2)

    await app.configureNativeSaveDialog(exportPath)
    await dialog.getByRole('button', { name: '导出账号数据' }).click()
    await expect(dialog.getByText('账号数据已保存到你选择的位置。')).toBeVisible({
      timeout: 60_000
    })
    const exported = JSON.parse(await readFile(exportPath, 'utf8')) as {
      schemaVersion: string
      account: { id: string; phone: string }
      devices: Array<{ id: string }>
      retention: { secretsExcluded: string[] }
    }
    expect(exported.schemaVersion).toBe('soma.account-export.v1')
    expect(exported.account).toMatchObject({ id: account.accountId, phone: account.phone })
    expect(exported.devices.map((device) => device.id).sort()).toEqual(
      [account.currentDeviceId, account.otherDeviceId].sort()
    )
    expect(exported.retention.secretsExcluded).toContain('session tokens')
    expect(await readFile(exportPath, 'utf8')).not.toContain(account.token)
    await dialog.getByRole('button', { name: '注销账号', exact: true }).click()
    const confirmation = dialog.getByRole('textbox', { name: '注销确认' })
    const permanentDelete = dialog.getByRole('button', { name: '永久注销', exact: true })
    await confirmation.fill('删除')
    await expect(permanentDelete).toBeDisabled()
    await confirmation.fill('注销')
    await expect(permanentDelete).toBeEnabled()
    await page.screenshot({
      path: testInfo.outputPath('g5-account-delete-confirmation.png'),
      fullPage: true
    })

    await permanentDelete.click()
    await expect(dialog.getByText(/账号已注销。剩余 123,400 点已冲销/)).toBeVisible({
      timeout: 60_000
    })
    await expectSignedOut(page)
    expect(existsSync(join(app.getStorageRoot(), 'soma-commerce-session.bin'))).toBe(false)

    for (const token of [account.token, account.otherToken]) {
      const response = await fetch(`${operationsUrl.replace(/\/$/u, '')}/v1/me`, {
        headers: { authorization: `Bearer ${token}` }
      })
      expect(response.status).toBe(401)
    }

    page = await app.restart()
    await openAccountDialog(page)
    await expectSignedOut(page)
    await page.screenshot({
      path: testInfo.outputPath('g5-account-signed-out-after-restart.png'),
      fullPage: true
    })
  } finally {
    await rm(exportDirectory, { recursive: true, force: true }).catch(() => undefined)
  }
})
