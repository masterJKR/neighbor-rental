import { test, expect } from './support/test'
import { itemIds } from './support/fixtures'

async function seedWishlist(
  page: import('@playwright/test').Page,
  ids: string[],
) {
  await page.addInitScript((itemIds) => {
    localStorage.setItem('gakkai_wishlist', JSON.stringify(itemIds))
  }, ids)
}

test('TC-WISH-001/008 | 여러 희망 목록 항목과 개수를 표시한다', async ({
  page,
}) => {
  await seedWishlist(page, [itemIds.tool, itemIds.electronics, itemIds.camping])
  await page.goto('/wishlist')

  await expect(page.locator('.wishlist-list li')).toHaveCount(3)
  await expect(page.getByText('저장한 물품 3개')).toBeVisible()
})

test('TC-WISH-002 | 비어 있는 희망 목록 안내를 표시한다', async ({ page }) => {
  await page.goto('/wishlist')

  await expect(
    page.getByText('아직 희망 목록에 담긴 물품이 없습니다.'),
  ).toBeVisible()
})

test('TC-WISH-003/011 | 삭제 후 카드, 개수, localStorage를 즉시 갱신한다', async ({
  page,
}) => {
  await seedWishlist(page, [itemIds.tool, itemIds.electronics, itemIds.camping])
  await page.goto('/wishlist')
  await page.locator('.wishlist-remove-button').nth(1).click()

  await expect(page.locator('.wishlist-list li')).toHaveCount(2)
  await expect(page.getByText('저장한 물품 2개')).toBeVisible()
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('gakkai_wishlist')))
    .toBe(JSON.stringify([itemIds.tool, itemIds.camping]))
})

test('TC-WISH-004 | 저장된 UUID 항목을 상세에서 연다', async ({ page }) => {
  await seedWishlist(page, [itemIds.electronics])
  await page.goto('/wishlist')
  await page.getByRole('link', { name: /블루투스 스피커/ }).click()

  await expect(page).toHaveURL(new RegExp(`/items/${itemIds.electronics}$`))
  await expect(
    page.getByRole('heading', { name: '블루투스 스피커' }),
  ).toBeVisible()
  await expect(page.locator('.rental-estimate strong')).toHaveText('3,000원')
})

test('TC-WISH-005 | 희망 목록은 새로고침 후에도 복원된다', async ({ page }) => {
  await page.goto(`/items/${itemIds.tool}`)
  await page.getByRole('button', { name: '희망 목록 추가' }).click()
  await page.goto('/wishlist')
  await expect(page.locator('.wishlist-list li')).toHaveCount(1)

  await page.reload()
  await expect(page.locator('.wishlist-list li')).toHaveCount(1)
  await expect(page.getByText('저장한 물품 1개')).toBeVisible()
})

test('TC-WISH-012 | 손상된 JSON에서도 앱이 안전하게 빈 목록을 표시한다', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('gakkai_wishlist', '{broken-json')
  })
  await page.goto('/wishlist')

  await expect(
    page.getByText('아직 희망 목록에 담긴 물품이 없습니다.'),
  ).toBeVisible()
  await expect(page.getByRole('alert')).toContainText(
    '저장된 희망 목록을 읽을 수 없습니다.',
  )
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('gakkai_wishlist')))
    .toBe('{broken-json')
})

test('TC-WISH-013 | 복원된 중복 ID는 한 항목으로 표시한다', async ({
  page,
}) => {
  await seedWishlist(page, [itemIds.tool, itemIds.tool])
  await page.goto('/wishlist')

  await expect(page.locator('.wishlist-list li')).toHaveCount(1)
  await expect(page.getByText('저장한 물품 1개')).toBeVisible()
})

test('TC-WISH-007/009 | 이미 저장된 항목을 다시 추가하지 않는다', async ({
  page,
}) => {
  await seedWishlist(page, [itemIds.tool])
  await page.goto(`/items/${itemIds.tool}`)

  await expect(page.getByRole('button', { name: '추가됨' })).toBeDisabled()
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('gakkai_wishlist')))
    .toBe(JSON.stringify([itemIds.tool]))
})
