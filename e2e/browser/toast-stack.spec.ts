import { expect, test } from '@playwright/test'

for (const viewport of [
  { width: 1000, height: 720 },
  { width: 390, height: 844 }
]) {
  test(`keeps update and ordinary toasts in separate rows at ${viewport.width}px`, async ({
    page
  }) => {
    await page.setViewportSize(viewport)
    await page.goto('/toast-stack.html')

    const ordinary = page.getByTestId('ordinary-toast')
    const update = page.locator('[data-runtime-update-state="S27"] [role="status"]')
    await expect(ordinary).toBeVisible()
    await expect(update).toBeVisible()
    await expect(page.locator('[data-action-toast-stack] [role="status"]')).toHaveCount(2)

    const ordinaryBox = (await ordinary.boundingBox())!
    const updateBox = (await update.boundingBox())!
    expect(updateBox.y).toBeGreaterThanOrEqual(ordinaryBox.y + ordinaryBox.height)
    expect(ordinaryBox.x).toBeGreaterThanOrEqual(0)
    expect(updateBox.x).toBeGreaterThanOrEqual(0)
    expect(ordinaryBox.x + ordinaryBox.width).toBeLessThanOrEqual(viewport.width)
    expect(updateBox.x + updateBox.width).toBeLessThanOrEqual(viewport.width)
  })
}
