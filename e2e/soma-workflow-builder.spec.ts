import { expect } from '@playwright/test'

import { test } from './fixtures/electron-app'
import { setViewport } from './fixtures/viewport'

test('builds, binds, unbinds, saves, and reopens a workflow from research steps', async ({
  app
}) => {
  test.setTimeout(180_000)
  const page = await app.completeOnboarding()
  await page.evaluate(() => window.api.locale.setPreference({ preference: 'zh-Hans' }))
  await page.reload({ waitUntil: 'domcontentloaded' })
  await setViewport(page, 1440, 960)

  const navigation = page.getByRole('navigation', { name: /Soma .*导航/u })
  await expect(navigation).toBeVisible({ timeout: 120_000 })
  await navigation.getByRole('button', { name: '研究工作流', exact: true }).click()
  await page.getByRole('button', { name: '新建工作流', exact: true }).click()
  await page.getByRole('textbox', { name: '工作流名称' }).fill('自动化审计工作流')

  await expect(page.getByRole('tab', { name: /研究步骤/u })).toBeVisible()
  await expect(page.getByRole('tab', { name: /能力资源/u })).toBeVisible()
  await page.getByRole('textbox', { name: '搜索工作流步骤' }).fill('质控样本并检出候选变异')
  await page
    .getByRole('button', { name: /质控样本并检出候选变异/u })
    .first()
    .click()
  await expect(page.locator('[data-workflow-node-id]')).toHaveCount(1)
  await expect(page.getByText('尚未绑定能力', { exact: false })).toBeVisible()

  await page.getByRole('textbox', { name: '搜索工作流步骤' }).fill('构建并校验研究队列')
  await page
    .getByRole('button', { name: /构建并校验研究队列/u })
    .first()
    .click()
  await expect(page.locator('[data-workflow-node-id]')).toHaveCount(2)
  const sourceHandle = page
    .locator('[data-workflow-node-id]')
    .first()
    .locator('button[title="拖到另一个步骤即可连线"]')
  const sourceBox = await sourceHandle.boundingBox()
  const targetBox = await page.locator('[data-workflow-node-id]').nth(1).boundingBox()
  if (!sourceBox || !targetBox) throw new Error('Workflow node handles are unavailable')
  await page.mouse.move(sourceBox.x + sourceBox.width / 2, sourceBox.y + sourceBox.height / 2)
  await page.mouse.down()
  await page.mouse.move(targetBox.x + targetBox.width / 2, targetBox.y + targetBox.height / 2, {
    steps: 8
  })
  await page.mouse.up()
  await expect(page.getByText('2 个步骤 · 1 条连线', { exact: true })).toBeVisible()
  await page.locator('[data-workflow-node-id]').first().click()

  await page.getByRole('tab', { name: /能力资源/u }).click()
  await page.getByRole('textbox', { name: '搜索工作流能力' }).fill('literature-review')
  await page.getByRole('button', { name: /将 文献综述 绑定到当前步骤/u }).click()
  await expect(page.getByText('已将能力绑定到此步骤。', { exact: true })).toBeVisible()

  const boundPanel = page.getByText('已绑定能力', { exact: true }).locator('..').locator('..')
  await expect(boundPanel).toContainText('文献综述')
  await expect(boundPanel.getByText('skill:literature-review', { exact: true })).toBeHidden()
  await boundPanel.getByRole('button', { name: '改由智能体自动选择能力' }).click()
  await expect(page.getByText('尚未绑定能力', { exact: false })).toBeVisible()

  await page.getByRole('button', { name: '保存工作流', exact: true }).click()
  await expect(page.getByText('工作流已保存。', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '工作流', exact: true }).click()
  await page.getByRole('textbox', { name: '搜索工作流' }).fill('自动化审计工作流')
  await expect(page.getByText('自动化审计工作流', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '打开 自动化审计工作流', exact: true }).click()
  await expect(page.locator('[data-workflow-node-id]')).toHaveCount(2)
  await expect(page.getByText('2 个步骤 · 1 条连线', { exact: true })).toBeVisible()
  await page.locator('[data-workflow-node-id]').first().click()
  await expect(page.getByText('尚未绑定能力', { exact: false })).toBeVisible()

  await setViewport(page, 1024, 768)
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    .toBe(true)
})

test('keeps template steps inside their professional domain', async ({ app }) => {
  const page = await app.completeOnboarding()
  await page.evaluate(() => window.api.locale.setPreference({ preference: 'zh-Hans' }))
  await page.reload({ waitUntil: 'domcontentloaded' })

  const navigation = page.getByRole('navigation', { name: /Soma .*导航/u })
  await expect(navigation).toBeVisible({ timeout: 120_000 })
  await navigation.getByRole('button', { name: '研究工作流', exact: true }).click()
  await page.getByRole('button', { name: '打开 WGS 胚系变异分析', exact: true }).click()

  await expect(page.getByRole('combobox', { name: '步骤专业领域' })).toHaveValue('基因组与变异')
  await expect(page.getByText('15 个可用步骤', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /转录组/u })).toHaveCount(0)
})
