import { test, expect } from './support/test'
import { itemIds, labItemIds, rentalItems } from './support/fixtures'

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

test('상세 페이지에 평균 별점과 최신 리뷰를 표시한다', async ({
  page,
  supabase,
}) => {
  const rentalId = 'c4cc1a93-7536-41d1-8438-8a215b70d74c'
  supabase.rentalApplications.push({
    id: rentalId,
    item_id: labItemIds.tool,
    renter_id: 'a6e2d445-8eed-471a-9c4a-9cb1da8fdb1a',
    start_date: '2026-12-18',
    end_date: '2026-12-20',
    daily_price: 5000,
    total_price: 15000,
    status: 'RETURNED',
    approved_at: '2026-12-17T10:00:00.000Z',
    returned_at: '2026-12-20T10:00:00.000Z',
    created_at: '2026-12-17T10:00:00.000Z',
    lab_items: {
      item_name: '전동드릴',
      image_url: rentalItems[0].image_url,
      category: '공구',
      owner_id: rentalItems[0].user_id ?? null,
    },
  })
  supabase.reviews.push(
    {
      rental_id: rentalId,
      author_id: 'a6e2d445-8eed-471a-9c4a-9cb1da8fdb1a',
      rating: 5,
      body: '최신 리뷰입니다.',
      created_at: '2026-12-20T12:00:00.000Z',
    },
    {
      rental_id: rentalId,
      author_id: 'b6e2d445-8eed-471a-9c4a-9cb1da8fdb1a',
      rating: 4,
      body: '이전 리뷰입니다.',
      created_at: '2026-12-19T12:00:00.000Z',
    },
  )

  await page.goto(`/items/${itemIds.tool}`)

  await expect(page.locator('.detail-rating-summary')).toContainText(
    '4.5 (리뷰 2개)',
  )
  await expect(page.getByRole('heading', { name: '이용자 리뷰' })).toBeVisible()
  await expect(page.locator('.item-reviews-summary strong')).toHaveText('4.5')
  await expect(page.locator('.item-reviews-count')).toHaveText('2개')
  await expect(page.locator('.item-review-body')).toHaveText([
    '최신 리뷰입니다.',
    '이전 리뷰입니다.',
  ])
  await expect(page.getByText('작성자 a6e2d445')).toBeVisible()

  const rentalLookup = supabase.requests.rest.find(
    (request) =>
      request.method === 'GET' &&
      new URL(request.url).pathname.endsWith('/lab_rentals') &&
      new URL(request.url).searchParams.has('item_id'),
  )
  expect(new URL(rentalLookup?.url ?? '').searchParams.get('item_id')).toBe(
    `eq.${labItemIds.tool}`,
  )
  const reviewLookup = supabase.requests.rest.find(
    (request) =>
      request.method === 'GET' &&
      new URL(request.url).pathname.endsWith('/lab_reviews'),
  )
  expect(reviewLookup).toBeDefined()
  expect(new URL(reviewLookup?.url ?? '').searchParams.get('order')).toBe(
    'created_at.desc',
  )
})

test('리뷰 조회 실패 시 상세 물품 정보는 계속 표시한다', async ({
  page,
  supabase,
}) => {
  supabase.rentalApplications.push({
    id: 'd4cc1a93-7536-41d1-8438-8a215b70d74c',
    item_id: labItemIds.tool,
    renter_id: 'a6e2d445-8eed-471a-9c4a-9cb1da8fdb1a',
    start_date: '2026-12-18',
    end_date: '2026-12-20',
    daily_price: 5000,
    total_price: 15000,
    status: 'RETURNED',
    approved_at: '2026-12-17T10:00:00.000Z',
    returned_at: '2026-12-20T10:00:00.000Z',
    created_at: '2026-12-17T10:00:00.000Z',
    lab_items: {
      item_name: '전동드릴',
      image_url: rentalItems[0].image_url,
      category: '공구',
      owner_id: rentalItems[0].user_id ?? null,
    },
  })
  supabase.reviewListFailure = true
  await page.goto(`/items/${itemIds.tool}`)

  await expect(page.getByRole('heading', { name: '전동드릴' })).toBeVisible()
  await expect(page.getByRole('alert')).toContainText(
    '리뷰를 불러오지 못했습니다: mock review list failed',
  )
})
