import { test, expect } from './support/test'
import { itemIds } from './support/fixtures'

async function setRentalDays(page: import('@playwright/test').Page, days: number) {
  const startValue = await page.getByLabel('대여 시작일').inputValue()
  const endDate = new Date(`${startValue}T00:00:00.000Z`)
  endDate.setUTCDate(endDate.getUTCDate() + days - 1)
  await page
    .getByLabel('반납 예정일')
    .fill(endDate.toISOString().slice(0, 10))
}

test('TC-UUID-001 | UUID 경로에서 해당 물품을 조회한다', async ({
  page,
  supabase,
}) => {
  await page.goto(`/items/${itemIds.tool}`)

  await expect(page.getByRole('heading', { name: '전동드릴' })).toBeVisible()
  expect(
    supabase.requests.rest.some(
      (request) =>
        new URL(request.url).searchParams.get('item_id') === `eq.${itemIds.tool}`,
    ),
  ).toBe(true)
})

test('TC-UUID-002 | 없는 UUID는 ITEM_NOT_FOUND로 처리한다', async ({ page }) => {
  const missingId = '00000000-0000-4000-8000-000000000000'
  await page.goto(`/items/${missingId}`)

  await expect(page.locator('.detail-error-code')).toHaveText('ITEM_NOT_FOUND')
  await expect(
    page.getByRole('button', { name: '목록으로 돌아가기' }),
  ).toBeVisible()
})

test('TC-DETAIL-003/006 | 3일 대여료를 정확히 계산한다', async ({ page }) => {
  await page.goto(`/items/${itemIds.tool}`)
  await setRentalDays(page, 3)

  await expect(page.locator('.rental-estimate strong')).toHaveText('15,000원')
})

test('TC-DETAIL-004 | 비어 있는 기간은 거부하고 예상 요금을 숨긴다', async ({
  page,
}) => {
  await page.goto(`/items/${itemIds.tool}`)
  await page.getByLabel('반납 예정일').fill('')

  await expect(page.getByRole('alert')).toContainText('INVALID_RENTAL_DAYS')
  await expect(page.locator('.rental-estimate')).toHaveCount(0)
})

test('TC-DETAIL-005 | 31일 기간은 거부하고 예상 요금을 숨긴다', async ({
  page,
}) => {
  await page.goto(`/items/${itemIds.tool}`)
  await setRentalDays(page, 31)

  await expect(page.getByRole('alert')).toContainText('INVALID_RENTAL_DAYS')
  await expect(page.locator('.rental-estimate')).toHaveCount(0)
})

test('TC-DETAIL-007 | 대여 기간 변경 시 예상 요금을 갱신한다', async ({
  page,
}) => {
  await page.goto(`/items/${itemIds.tool}`)
  await setRentalDays(page, 3)
  await expect(page.locator('.rental-estimate strong')).toHaveText('15,000원')

  await setRentalDays(page, 5)
  await expect(page.locator('.rental-estimate strong')).toHaveText('25,000원')
})

test('TC-DETAIL-008 | 상세에서 추가하면 희망 목록 버튼이 비활성화된다', async ({
  page,
}) => {
  await page.goto(`/items/${itemIds.tool}`)
  await page.getByRole('button', { name: '희망 목록 추가' }).click()

  await expect(page.getByRole('button', { name: '추가됨' })).toBeDisabled()
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('gakkai_wishlist')))
    .toBe(JSON.stringify([itemIds.tool]))
})

test('TC-DETAIL-013 | 최대 30일 대여료를 정확히 계산한다', async ({ page }) => {
  await page.goto(`/items/${itemIds.tool}`)
  await setRentalDays(page, 30)

  await expect(page.locator('.rental-estimate strong')).toHaveText('150,000원')
})
