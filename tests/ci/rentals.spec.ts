import { test, expect } from './support/test'
import {
  authUserFixture,
  itemIds,
  labItemIds,
  rentalItems,
} from './support/fixtures'
import type { SupabaseMockState } from './support/mockSupabase'

function dateInputValue(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function offsetDate(value: string, days: number) {
  const date = new Date(`${value}T00:00:00`)
  date.setDate(date.getDate() + days)
  return dateInputValue(date)
}

async function signIn(page: import('@playwright/test').Page) {
  await page.goto('/auth')
  await page.getByLabel('이메일').fill('member@example.com')
  await page.getByLabel('비밀번호').fill('password123')
  await page.locator('.auth-submit-button').click()
  await expect(page).toHaveURL(/#items$/)
}

async function addItemToWishlist(
  page: import('@playwright/test').Page,
  itemId: string,
) {
  if (page.url() === 'about:blank') await page.goto('/')
  await page.evaluate((id) => {
    localStorage.setItem('gakkai_wishlist', JSON.stringify([id]))
  }, itemId)
  await page.goto('/wishlist')
}

function addRentalFixture(
  supabase: SupabaseMockState,
  status = 'APPROVED',
): SupabaseMockState['rentalApplications'][number] {
  const rental = {
    id: 'd4cc1a93-7536-41d1-8438-8a215b70d74c',
    item_id: labItemIds.tool,
    renter_id: authUserFixture.id,
    start_date: '2026-12-18',
    end_date: '2026-12-20',
    daily_price: 5000,
    total_price: 15000,
    status,
    approved_at: '2026-12-17T10:00:00.000Z',
    returned_at: status === 'RETURNED' ? '2026-12-20T10:00:00.000Z' : null,
    created_at: '2026-12-17T10:00:00.000Z',
    lab_items: {
      item_name: '전동드릴',
      image_url: 'https://ci-images.invalid/tool.svg',
      category: '공구',
      owner_id: rentalItems[0].user_id ?? null,
    },
  }
  supabase.rentalApplications.push(rental)
  supabase.labDays.push({
    item_id: labItemIds.tool,
    use_day: '2026-12-20',
    rental_id: rental.id,
  })
  return rental
}

test('대여 신청은 APPROVED 내역과 사용 날짜를 저장하고 대여 목록으로 이동한다', async ({
  page,
  supabase,
}) => {
  await signIn(page)
  await addItemToWishlist(page, itemIds.tool)

  const startDate = dateInputValue(new Date())
  const endDate = offsetDate(startDate, 2)
  await page
    .getByLabel('전동드릴 대여 시작일')
    .fill(startDate)
  await page
    .getByLabel('전동드릴 반납 예정일')
    .fill(endDate)
  await page.getByRole('button', { name: '대여 신청' }).click()

  await expect(page).toHaveURL('/rentals')
  await expect(page.locator('.rental-list-notice')).toContainText(
    '대여 신청이 완료되었습니다.',
  )
  await expect(page.getByRole('heading', { name: '전동드릴' })).toBeVisible()
  await expect(page.getByText('수락됨 · APPROVED')).toBeVisible()
  await expect(page.getByText('1일 요금')).toBeVisible()
  await expect(page.getByText('15,000원')).toBeVisible()
  await expect(page.getByText('수락 일시')).toBeVisible()

  const rentalListRequest = supabase.requests.rest.find(
    (request) =>
      request.method === 'GET' &&
      new URL(request.url).pathname.endsWith('/lab_rentals'),
  )
  expect(rentalListRequest).toBeDefined()
  const rentalListUrl = new URL(rentalListRequest?.url ?? '')
  expect(rentalListUrl.searchParams.get('renter_id')).toBe(
    `eq.${authUserFixture.id}`,
  )
  expect(rentalListUrl.searchParams.get('order')).toBe('created_at.desc')

  const rentalRequest = supabase.requests.rest.find(
    (request) =>
      request.method === 'POST' && new URL(request.url).pathname.endsWith('/lab_rentals'),
  )
  expect(rentalRequest).toBeDefined()
  const rentalPayload = JSON.parse(rentalRequest?.body ?? '{}')
  expect(rentalPayload).toMatchObject({
    item_id: labItemIds.tool,
    renter_id: authUserFixture.id,
    start_date: startDate,
    end_date: endDate,
    daily_price: 5000,
    total_price: 15000,
    status: 'APPROVED',
  })
  expect(new Date(rentalPayload.approved_at).toISOString()).toBe(
    rentalPayload.approved_at,
  )
  const labItemLookups = supabase.requests.rest.filter(
    (request) =>
      request.method === 'GET' &&
      new URL(request.url).pathname.endsWith('/lab_items'),
  )
  const linkedItemLookup = labItemLookups.find(
    (request) => new URL(request.url).searchParams.has('id'),
  )
  expect(linkedItemLookup).toBeDefined()
  expect(new URL(linkedItemLookup?.url ?? '').searchParams.get('id')).toBe(
    `eq.${itemIds.tool}`,
  )
  const legacyMatchLookup = labItemLookups.find(
    (request) => new URL(request.url).searchParams.has('item_name'),
  )
  expect(legacyMatchLookup).toBeDefined()
  const legacyMatchUrl = new URL(legacyMatchLookup?.url ?? '')
  expect(legacyMatchUrl.searchParams.get('owner_id')).toBe(
    `eq.${rentalItems[0].user_id}`,
  )
  expect(legacyMatchUrl.searchParams.get('item_name')).toBe(
    `eq.${rentalItems[0].item_name}`,
  )
  expect(legacyMatchUrl.searchParams.get('condition')).toBe(
    `eq.${rentalItems[0].condition}`,
  )
  expect(supabase.labDays).toEqual([
    {
      item_id: labItemIds.tool,
      use_day: startDate,
      rental_id: supabase.rentalApplications[0].id,
    },
    {
      item_id: labItemIds.tool,
      use_day: offsetDate(startDate, 1),
      rental_id: supabase.rentalApplications[0].id,
    },
    {
      item_id: labItemIds.tool,
      use_day: endDate,
      rental_id: supabase.rentalApplications[0].id,
    },
  ])
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('gakkai_wishlist')))
    .toBe('[]')
})

test('이미 점유된 날짜가 있으면 대여 신청을 롤백하고 희망 목록을 유지한다', async ({
  page,
  supabase,
}) => {
  await signIn(page)
  await addItemToWishlist(page, itemIds.tool)
  supabase.labDaysConflict = true
  await page.getByRole('button', { name: '대여 신청' }).click()

  await expect(page.getByRole('alert')).toContainText(
    '이미 대여 중인 날짜가 포함되어 있습니다.',
  )
  await expect(page).toHaveURL(/\/wishlist$/)
  expect(supabase.deletedRentalIds).toEqual([
    'a4cc1a93-7536-41d1-8438-8a215b70d74c',
  ])
  expect(supabase.rentalApplications).toHaveLength(0)
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('gakkai_wishlist')))
    .toBe(JSON.stringify([itemIds.tool]))
})

test('기존 text 물품 ID는 소유자와 속성으로 lab_items를 연결한다', async ({
  page,
  supabase,
}) => {
  const legacyItemId = 'legacy-rental-item-001'
  supabase.items = [{ ...rentalItems[0], item_id: legacyItemId }]
  await signIn(page)
  await addItemToWishlist(page, legacyItemId)
  await page.getByRole('button', { name: '대여 신청' }).click()

  await expect(page).toHaveURL('/rentals')
  const labItemLookups = supabase.requests.rest.filter(
    (request) =>
      request.method === 'GET' &&
      new URL(request.url).pathname.endsWith('/lab_items'),
  )
  expect(
    labItemLookups.some((request) =>
      new URL(request.url).searchParams.has('id'),
    ),
  ).toBe(false)
  const rentalRequest = supabase.requests.rest.find(
    (request) =>
      request.method === 'POST' &&
      new URL(request.url).pathname.endsWith('/lab_rentals'),
  )
  expect(JSON.parse(rentalRequest?.body ?? '{}').item_id).toBe(labItemIds.tool)
})

test('소유자 정보가 없는 물품은 lab_items와 연결할 수 없다', async ({
  page,
}) => {
  await addItemToWishlist(page, 'item-001')

  await expect(
    page.getByText(/소유자 정보가 없어 lab_items.owner_id와 연결할 수 없습니다/),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: '대여 신청' })).toBeDisabled()
})

test('lab_items에 대응 물품이 없으면 신청하지 않고 목록을 유지한다', async ({
  page,
  supabase,
}) => {
  await signIn(page)
  await addItemToWishlist(page, itemIds.tool)
  supabase.labItems = []
  await page.getByRole('button', { name: '대여 신청' }).click()

  await expect(page.getByRole('alert')).toContainText(
    '대응하는 lab_items 물품이 없습니다. 기존 물품은 DB 동기화가 필요합니다.',
  )
  expect(
    supabase.requests.rest.some(
      (request) =>
        request.method === 'POST' &&
        new URL(request.url).pathname.endsWith('/lab_rentals'),
    ),
  ).toBe(false)
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('gakkai_wishlist')))
    .toBe(JSON.stringify([itemIds.tool]))
})

test('대여 기간이 30일을 넘으면 신청을 막는다', async ({ page }) => {
  await signIn(page)
  await addItemToWishlist(page, itemIds.tool)
  const startDate = dateInputValue(new Date())
  const overLimitDate = offsetDate(startDate, 30)

  await page.getByLabel('전동드릴 대여 시작일').fill(startDate)
  await page.getByLabel('전동드릴 반납 예정일').fill(overLimitDate)

  await expect(page.getByRole('alert')).toContainText(
    '1일 이상 30일 이하로 선택해 주세요.',
  )
  await expect(page.getByRole('button', { name: '대여 신청' })).toBeDisabled()
})

test('비로그인 사용자는 대여 목록에서 로그인 안내를 본다', async ({ page }) => {
  await page.goto('/rentals')

  await expect(
    page.getByRole('heading', { name: '로그인이 필요합니다' }),
  ).toBeVisible()
  await expect(page.getByRole('link', { name: '로그인하기' })).toHaveAttribute(
    'href',
    '/auth',
  )
})

test('대여 내역 조회 실패 후 다시 시도할 수 있다', async ({ page, supabase }) => {
  await signIn(page)
  supabase.rentalListFailure = true
  await page.goto('/rentals')

  await expect(page.getByRole('alert')).toContainText(
    '대여 내역을 불러오지 못했습니다',
  )
  await page.getByRole('button', { name: '다시 시도' }).click()
  await expect(
    page.getByText('아직 대여 내역이 없습니다.'),
  ).toBeVisible()
})

test('반납 완료 후 리뷰를 등록하고 반납 상태를 대여 목록에서 확인한다', async ({
  page,
  supabase,
}) => {
  const rental = addRentalFixture(supabase)
  rental.lab_items.owner_id = null
  await signIn(page)
  await page.goto('/rentals')
  await expect(page.getByRole('button', { name: '반납하기' })).toBeVisible()

  page.once('dialog', (dialog) => void dialog.dismiss())
  await page.getByRole('button', { name: '반납하기' }).click()
  expect(supabase.requests.rest.some((request) => request.method === 'PATCH')).toBe(
    false,
  )

  page.once('dialog', (dialog) => void dialog.accept())
  await page.getByRole('button', { name: '반납하기' }).click()
  await expect(page).toHaveURL(`/rentals/${rental.id}/review`)
  await expect(page.getByRole('heading', { name: '전동드릴' })).toBeVisible()
  await expect(page.getByText('2026.12.18 ~ 2026.12.20')).toBeVisible()
  await expect(page.getByText('반납 일시')).toBeVisible()

  await page.getByRole('button', { name: '리뷰 등록하기' }).click()
  await expect(page.getByText('별점을 선택해 주세요.')).toBeVisible()
  await expect(page.getByText('리뷰를 5자 이상 입력해 주세요.')).toBeVisible()
  await page.getByRole('button', { name: '5점' }).click()
  await page.getByLabel('리뷰 내용').fill('대여 과정이 편리했습니다.')
  await page.getByRole('button', { name: '리뷰 등록하기' }).click()

  await expect(page).toHaveURL('/rentals')
  await expect(page.locator('.rental-list-notice')).toContainText(
    '리뷰가 등록되었습니다.',
  )
  expect(supabase.rentalApplications[0].status).toBe('RETURNED')
  expect(supabase.rentalApplications[0].returned_at).toBeTruthy()
  expect(supabase.labDays).toHaveLength(0)
  expect(supabase.reviews).toMatchObject([
    {
      rental_id: rental.id,
      author_id: authUserFixture.id,
      target_id: rentalItems[0].user_id,
      rating: 5,
      body: '대여 과정이 편리했습니다.',
    },
  ])
  expect(
    supabase.requests.rest.some(
      (request) =>
        request.method === 'GET' &&
        new URL(request.url).pathname.endsWith('/lab_items') &&
        new URL(request.url).searchParams.get('id') === `eq.${labItemIds.tool}`,
    ),
  ).toBe(true)
  await expect(page.getByText('반납 완료 · RETURNED')).toBeVisible()
  await expect(page.getByText('반납 일시')).toBeVisible()
  await expect(page.getByRole('button', { name: '반납하기' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: '리뷰 작성하기' })).toBeVisible()
})

test('반납 업데이트 실패 시 오류를 표시하고 재시도할 수 있다', async ({
  page,
  supabase,
}) => {
  addRentalFixture(supabase)
  supabase.rentalReturnFailure = true
  await signIn(page)
  await page.goto('/rentals')
  page.once('dialog', (dialog) => void dialog.accept())
  await page.getByRole('button', { name: '반납하기' }).click()

  await expect(page.getByRole('alert')).toContainText(
    '반납 처리에 실패했습니다: mock rental return failed',
  )
  await expect(page.getByRole('button', { name: '반납하기' })).toBeEnabled()
  expect(supabase.labDays).toHaveLength(1)
})

test('리뷰 저장 실패 시 오류를 표시하고 작성 내용을 유지한다', async ({
  page,
  supabase,
}) => {
  const rental = addRentalFixture(supabase, 'RETURNED')
  supabase.reviewInsertFailure = true
  await signIn(page)
  await page.goto(`/rentals/${rental.id}/review`)
  await page.getByRole('button', { name: '5점' }).click()
  await page.getByLabel('리뷰 내용').fill('대여 과정이 편리했습니다.')
  await page.getByRole('button', { name: '리뷰 등록하기' }).click()

  await expect(page.getByRole('alert')).toContainText(
    '리뷰를 저장하지 못했습니다: mock review insert failed',
  )
  await expect(page).toHaveURL(`/rentals/${rental.id}/review`)
  await expect(page.getByLabel('리뷰 내용')).toHaveValue(
    '대여 과정이 편리했습니다.',
  )
  expect(supabase.reviews).toHaveLength(0)
})

test('자신의 물품이면 리뷰 insert 없이 안내한다', async ({ page, supabase }) => {
  const rental = addRentalFixture(supabase, 'RETURNED')
  rental.lab_items.owner_id = authUserFixture.id
  await signIn(page)
  await page.goto(`/rentals/${rental.id}/review`)
  await page.getByRole('button', { name: '5점' }).click()
  await page.getByLabel('리뷰 내용').fill('대여 과정이 편리했습니다.')
  await page.getByRole('button', { name: '리뷰 등록하기' }).click()

  await expect(page.getByRole('alert')).toHaveText(
    '본인이 등록한 물품에는 리뷰를 작성할 수 없습니다.',
  )
  expect(
    supabase.requests.rest.some(
      (request) =>
        request.method === 'POST' &&
        new URL(request.url).pathname.endsWith('/lab_reviews'),
    ),
  ).toBe(false)
})

test('DB CHECK 제약조건 오류도 본인 물품 리뷰 안내로 변환한다', async ({
  page,
  supabase,
}) => {
  const rental = addRentalFixture(supabase, 'RETURNED')
  supabase.reviewCheckFailure = true
  await signIn(page)
  await page.goto(`/rentals/${rental.id}/review`)
  await page.getByRole('button', { name: '5점' }).click()
  await page.getByLabel('리뷰 내용').fill('대여 과정이 편리했습니다.')
  await page.getByRole('button', { name: '리뷰 등록하기' }).click()

  await expect(page.getByRole('alert')).toHaveText(
    '본인이 등록한 물품에는 리뷰를 작성할 수 없습니다.',
  )
  expect(supabase.reviews).toHaveLength(0)
})

test('소유자 조회가 실패하면 리뷰 insert를 호출하지 않는다', async ({
  page,
  supabase,
}) => {
  const rental = addRentalFixture(supabase, 'RETURNED')
  rental.lab_items.owner_id = null
  supabase.labItems = []
  await signIn(page)
  await page.goto(`/rentals/${rental.id}/review`)
  await page.getByRole('button', { name: '5점' }).click()
  await page.getByLabel('리뷰 내용').fill('대여 과정이 편리했습니다.')
  await page.getByRole('button', { name: '리뷰 등록하기' }).click()

  await expect(page.getByRole('alert')).toContainText(
    '물품 소유자 정보를 확인하지 못해 리뷰를 저장하지 않았습니다:',
  )
  expect(
    supabase.requests.rest.some(
      (request) =>
        request.method === 'POST' &&
        new URL(request.url).pathname.endsWith('/lab_reviews'),
    ),
  ).toBe(false)
})

test('undefined target_id는 UUID 검증에서 차단하고 필드를 안내한다', async ({
  page,
  supabase,
}) => {
  const rental = addRentalFixture(supabase, 'RETURNED')
  rental.lab_items.owner_id = 'undefined'
  await signIn(page)
  await page.goto(`/rentals/${rental.id}/review`)
  await page.getByRole('button', { name: '5점' }).click()
  await page.getByLabel('리뷰 내용').fill('대여 과정이 편리했습니다.')
  await page.getByRole('button', { name: '리뷰 등록하기' }).click()

  await expect(page.getByRole('alert')).toHaveText(
    '올바르지 않은 UUID 값이 있어 리뷰를 저장하지 않았습니다: target_id.',
  )
  expect(
    supabase.requests.rest.some(
      (request) =>
        request.method === 'POST' &&
        new URL(request.url).pathname.endsWith('/lab_reviews'),
    ),
  ).toBe(false)
})

test('대여 물품 ID가 없으면 owner_id fallback 요청을 보내지 않는다', async ({
  page,
  supabase,
}) => {
  const rental = addRentalFixture(supabase, 'RETURNED')
  rental.item_id = undefined
  rental.lab_items.owner_id = null
  await signIn(page)
  await page.goto(`/rentals/${rental.id}/review`)
  await page.getByRole('button', { name: '5점' }).click()
  await page.getByLabel('리뷰 내용').fill('대여 과정이 편리했습니다.')
  await page.getByRole('button', { name: '리뷰 등록하기' }).click()

  await expect(page.getByRole('alert')).toHaveText(
    '대여 물품 ID가 없거나 올바른 UUID가 아니어서 소유자 정보를 조회할 수 없습니다.',
  )
  expect(
    supabase.requests.rest.some(
      (request) =>
        request.method === 'GET' &&
        new URL(request.url).pathname.endsWith('/lab_items') &&
        new URL(request.url).searchParams.get('id') === 'eq.undefined',
    ),
  ).toBe(false)
  expect(
    supabase.requests.rest.some(
      (request) =>
        request.method === 'POST' &&
        new URL(request.url).pathname.endsWith('/lab_reviews'),
    ),
  ).toBe(false)
})

test('이미 작성한 리뷰는 중복 안내를 표시한다', async ({ page, supabase }) => {
  const rental = addRentalFixture(supabase, 'RETURNED')
  supabase.reviews.push({
    rental_id: rental.id,
    author_id: authUserFixture.id,
    target_id: rentalItems[0].user_id,
    rating: 4,
    body: '이미 작성한 리뷰입니다.',
  })
  await signIn(page)
  await page.goto(`/rentals/${rental.id}/review`)
  await page.getByRole('button', { name: '5점' }).click()
  await page.getByLabel('리뷰 내용').fill('다시 작성한 리뷰입니다.')
  await page.getByRole('button', { name: '리뷰 등록하기' }).click()

  await expect(page.getByRole('alert')).toHaveText(
    '이미 이 대여 건에 대한 리뷰를 작성했습니다.',
  )
  expect(supabase.reviews).toHaveLength(1)
})

test('비로그인 사용자는 리뷰 페이지에서 로그인 안내를 본다', async ({
  page,
}) => {
  await page.goto('/rentals/d4cc1a93-7536-41d1-8438-8a215b70d74c/review')

  await expect(
    page.getByRole('heading', { name: '로그인이 필요합니다' }),
  ).toBeVisible()
  await expect(page.getByRole('link', { name: '로그인하기' })).toHaveAttribute(
    'href',
    '/auth',
  )
})
