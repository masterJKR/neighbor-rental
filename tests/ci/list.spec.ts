import { test, expect } from './support/test'
import { itemIds, rentalItems } from './support/fixtures'
import { mockImageFailure } from './support/mockSupabase'

test('TC-SUP-001 | 목록 조회는 최신순 요청과 응답 필드 매핑을 사용한다', async ({
  page,
  supabase,
}) => {
  await page.goto('/')

  const cards = page.locator('.nearby-items-grid .rental-card-link')
  await expect(cards).toHaveCount(3)
  await expect(cards.nth(0)).toContainText('전동드릴')
  await expect(cards.nth(0)).toContainText('5,000')
  await expect(cards.nth(1)).toContainText('전자기기')
  await expect(cards.nth(2)).toContainText('캠핑')
  expect(new URL(supabase.requests.rest[0].url).searchParams.get('order')).toBe(
    'created_at.desc',
  )
  expect(supabase.items.map((item) => item.item_id)).toEqual([
    itemIds.tool,
    itemIds.electronics,
    itemIds.camping,
  ])
})

test('TC-LIST-002 | Supabase가 빈 목록을 반환하면 빈 상태를 표시한다', async ({
  page,
  supabase,
}) => {
  supabase.items = []
  await page.goto('/')

  await expect(page.getByText('총 0개')).toBeVisible()
  await expect(page.getByRole('status')).toHaveText('등록된 물품이 없습니다.')
})

test('TC-LIST-003 | 이름 검색은 일치하는 물품만 표시한다', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('searchbox', { name: '찾는 물건 이름' }).fill('드릴')
  await page.getByRole('button', { name: '검색' }).click()

  const cards = page.locator('.nearby-items-grid .rental-card-link')
  await expect(cards).toHaveCount(1)
  await expect(cards.first()).toContainText('전동드릴')
})

test('TC-LIST-004 | 일치하는 항목이 없으면 검색 결과 없음을 표시한다', async ({
  page,
}) => {
  await page.goto('/')
  await page
    .getByRole('searchbox', { name: '찾는 물건 이름' })
    .fill('존재하지않는물품')
  await page.getByRole('button', { name: '검색' }).click()

  await expect(page.getByRole('status')).toContainText(
    '검색 조건에 맞는 물품이 없습니다.',
  )
})

test('TC-LIST-005 | 카테고리 필터는 해당 카테고리만 표시한다', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: '공구' }).click()

  const cards = page.locator('.nearby-items-grid .rental-card-link')
  await expect(cards).toHaveCount(1)
  await expect(cards.first()).toContainText('공구')
})

test('TC-LIST-006 | 검색어와 카테고리 필터를 AND 조건으로 적용한다', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('searchbox', { name: '찾는 물건 이름' }).fill('드릴')
  await page.getByRole('button', { name: '검색' }).click()
  await page.getByRole('button', { name: '공구' }).click()

  const cards = page.locator('.nearby-items-grid .rental-card-link')
  await expect(cards).toHaveCount(1)
  await expect(cards.first()).toContainText('전동드릴')
})

test('TC-LIST-007 | 카드 선택 시 해당 UUID 상세로 이동한다', async ({
  page,
}) => {
  await page.goto('/')
  await page
    .getByRole('link', { name: '전동드릴 상세 보기' })
    .click()

  await expect(page).toHaveURL(new RegExp(`/items/${itemIds.tool}$`))
  await expect(page.getByRole('heading', { name: '전동드릴' })).toBeVisible()
})

test('TC-LIST-008 | 초기화는 검색어와 카테고리 필터를 해제한다', async ({
  page,
}) => {
  await page.goto('/')
  const cards = page.locator('.nearby-items-grid .rental-card-link')
  await expect(cards).toHaveCount(3)

  await page.getByRole('searchbox', { name: '찾는 물건 이름' }).fill('드릴')
  await page.getByRole('button', { name: '검색' }).click()
  await page.getByRole('button', { name: '공구' }).click()
  await page.getByRole('button', { name: '초기화' }).click()

  await expect(
    page.getByRole('searchbox', { name: '찾는 물건 이름' }),
  ).toHaveValue('')
  await expect(page.getByRole('button', { name: '전체' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(cards).toHaveCount(3)
})

test('TC-LIST-009 | 이미지 404 시 카드 대체 일러스트를 표시한다', async ({
  page,
}) => {
  await mockImageFailure(page, rentalItems[0].image_url)
  await page.goto('/')

  const card = page
    .locator('.nearby-items-grid .rental-card-link')
    .filter({ hasText: '전동드릴' })
  await expect(card.locator('.product-illustration')).toBeVisible()
  await expect(card.locator('.rental-card-photo')).toHaveCount(0)
})

test('TC-COMMON-004 | 목록 로드 실패 후 재시도로 데이터를 표시한다', async ({
  page,
  supabase,
}) => {
  supabase.failNextListRequest = true

  await page.goto('/')
  await expect(page.getByRole('alert')).toContainText('temporary failure')
  const requestsBeforeRetry = supabase.requests.rest.length
  await page.getByRole('button', { name: '다시 시도' }).click()
  await expect(
    page.getByRole('link', { name: '전동드릴 상세 보기' }),
  ).toBeVisible()
  expect(supabase.listFailures).toBe(1)
  expect(supabase.requests.rest.length).toBeGreaterThan(requestsBeforeRetry)
  expect(supabase.unexpectedRequests).toEqual([])
})
