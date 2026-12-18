import { test, expect } from './support/test'
import { itemIds } from './support/fixtures'

test('TC-COMMON-001 | 홈에서 주 메뉴로 희망 목록에 이동한다', async ({
  page,
}) => {
  await page.goto('/')

  await page
    .getByRole('navigation', { name: '주 메뉴' })
    .getByRole('link', { name: /희망 목록/ })
    .click()

  await expect(page).toHaveURL(/\/wishlist$/)
  await expect(page.getByRole('heading', { name: '희망 목록' })).toBeVisible()
})

test('TC-COMMON-005 | 상세 화면에서 MVP 거래 제한을 안내한다', async ({
  page,
}) => {
  await page.goto(`/items/${itemIds.tool}`)

  await expect(page.getByRole('note')).toContainText(
    '체험용 MVP입니다. 실제 예약·결제·거래는 지원하지 않습니다.',
  )
})

test('TC-COMMON-006 (TC-SUP-002) | 정의되지 않은 경로를 안전하게 표시한다', async ({
  page,
}) => {
  await page.goto('/not-exist-route')

  await expect(
    page.getByRole('heading', { name: '페이지를 찾을 수 없습니다.' }),
  ).toBeVisible()
  await expect(page.getByRole('link', { name: '홈으로 돌아가기' })).toHaveAttribute(
    'href',
    '/',
  )
})
