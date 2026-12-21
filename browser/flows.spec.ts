import { test, expect } from '@playwright/test'
import { fixtures } from '../lib/fixtures'
test('desk filters, staff follow-up, reporting and reviewed quiz setup', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.entry')).toHaveCount(10)
  await page.getByRole('button', { name: 'Needs review 3' }).click()
  await expect(page.locator('.entry')).toHaveCount(3)
  await page.getByLabel('Filter by property').selectOption('harbor')
  await expect(page.locator('.entry')).toHaveCount(2)
  await page.getByLabel('Find guest').fill('804')
  await page.locator('.entry').click()
  await expect(page.getByText('Reserve your spot in advance', { exact: false })).toBeVisible()
  await page.getByText('View source rule').click()
  await expect(page.locator('blockquote')).toContainText('$18')
  await page.keyboard.press('Escape')
  await page.getByText('Rule insights').click()
  await expect(page.locator('.metric.entry').first()).toBeVisible()
  await page.locator('.metric.entry').first().click()
  await expect(page.getByRole('dialog')).toContainText('Source rule')
  await page.keyboard.press('Escape')
  await page.getByText('Quiz setup').click()
  for (const p of ['Harbor Lofts', 'Pine Court']) {
    await page.locator('.propertyPanel').filter({ hasText: p }).getByText('Prepare quiz').click()
    await expect(page.getByRole('dialog')).toContainText('7 questions')
    await expect(page.getByRole('dialog')).toContainText('Reviewed fallback')
    await page.keyboard.press('Escape')
  }
})
test('mobile reload, completed grade, retake, first-attempt report', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await expect(page.locator('.entry')).toHaveCount(10)
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390)
  await page.getByRole('button', { name: 'Guest quiz' }).click()
  await page
    .getByRole('dialog')
    .getByRole('link', { name: /Ava Chen/ })
    .click()
  await expect(page.getByText('Question 1 of 7')).toBeVisible()
  for (const round of [1, 2]) {
    for (let i = 0; i < 7; i++) {
      await expect(page.getByText('Question ' + (i + 1) + ' of 7')).toBeVisible()
      const prompt = await page.locator('.quizBody h2').innerText()
      const q = fixtures.harbor.find((x) => x.prompt === prompt)!
      const ids = round === 1 && q.topic === 'Parking' ? [0] : q.correct
      for (const k of ids) {
        const option = page.locator('.option').nth(k)
        await option.click()
        await expect(option).toHaveAttribute('aria-pressed', 'true')
      }
      if (i === 0 && round === 1) {
        await page.reload()
        await page.getByText('Back', { exact: true }).click()
        await expect(page.locator('.option').nth(ids[0])).toHaveAttribute('aria-pressed', 'true')
      }
      await page.getByText(i === 6 ? 'Submit quiz' : 'Next question').click()
    }
    await expect(page.getByText('Attempt ' + round + ' complete')).toBeVisible()
    if (round === 1) {
      await page.reload()
      await expect(page.getByText('6 of 7 fully correct', { exact: false })).toBeVisible()
      await page.getByText('Retake quiz').click()
    }
  }
  await expect(page.locator('.grade')).toHaveText('100%')
  await page.getByText('Front desk').click()
  await expect(page.locator('.entry').filter({ hasText: 'Ava Chen' })).toContainText('Ready')
  await page.getByText('Rule insights').click()
  const parking = page
    .locator('.metric.entry')
    .filter({ hasText: 'Harbor Lofts' })
    .filter({ hasText: 'Parking' })
  await expect(parking).toContainText('2 of 5')
})
