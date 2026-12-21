import { test, expect } from './support/test'
import { imageFileFixture } from './support/fixtures'
import { mapToLabCategory } from '../../src/utils/labItemCategory'

test('lab_items 카테고리를 CHECK 허용 값으로 매핑한다', () => {
  expect(
    ['TOOL', 'CAMPING', 'HOME', 'ETC', 'APPLIANCE', 'ELECTRONICS'].map(
      mapToLabCategory,
    ),
  ).toEqual(['공구', '캠핑·레저', '생활용품', '기타', '기타', '기타'])
  expect(mapToLabCategory('unknown')).toBe('기타')
})

async function signIn(page: import('@playwright/test').Page) {
  await page.goto('/auth')
  await page.getByLabel('이메일').fill('member@example.com')
  await page.getByLabel('비밀번호').fill('password123')
  await page.locator('.auth-submit-button').click()
  await expect(page).toHaveURL(/#items$/)
}

async function fillValidRegistration(page: import('@playwright/test').Page) {
  await page.locator('#item-image').setInputFiles(imageFileFixture)
  await page.getByLabel('물품명').fill('CI 테스트 물품')
  await page.getByLabel('카테고리').selectOption('TOOL')
  await page.getByLabel('물품 상태').selectOption('양호')
  await page.getByLabel('1일 대여 요금').fill('5000')
  await page.getByLabel('상세 설명').fill('CI에서 모킹하는 등록 테스트입니다.')
}

test('TC-AUTH-001 | 이메일과 비밀번호 입력을 Auth 요청 전에 검증한다', async ({
  page,
  supabase,
}) => {
  await page.goto('/auth?mode=signup')
  await page.getByLabel('이메일').fill('잘못된 이메일')
  await page.getByLabel('비밀번호', { exact: true }).fill('12345')
  await page.getByLabel('비밀번호 확인').fill('123456')
  await page.locator('.auth-submit-button').click()

  await expect(page.getByText('올바른 이메일 주소를 입력해 주세요.')).toBeVisible()
  await expect(page.getByText('비밀번호는 6자 이상 입력해 주세요.')).toBeVisible()
  await expect(page.getByText('비밀번호가 일치하지 않습니다.')).toBeVisible()
  expect(supabase.requests.auth).toHaveLength(0)
})

test('TC-AUTH-002 | 회원가입 확인 안내와 로그인 세션을 처리한다', async ({
  page,
  supabase,
}) => {
  await page.goto('/auth?mode=signup')
  await page.getByLabel('이메일').fill('member@example.com')
  await page.getByLabel('비밀번호', { exact: true }).fill('password123')
  await page.getByLabel('비밀번호 확인').fill('password123')
  await page.locator('.auth-submit-button').click()
  await expect(page.getByRole('status')).toContainText(
    '이메일을 확인해 인증을 마쳐 주세요.',
  )

  await page.getByRole('button', { name: '로그인' }).click()
  await page.getByLabel('이메일').fill('member@example.com')
  await page.getByLabel('비밀번호').fill('password123')
  await page.locator('.auth-submit-button').click()
  await expect(page).toHaveURL(/#items$/)
  await expect(page.getByText('member@example.com', { exact: true })).toBeVisible()

  await page.reload()
  await expect(page.getByText('member@example.com', { exact: true })).toBeVisible()
  await page
    .getByRole('navigation', { name: '주 메뉴' })
    .getByRole('button', { name: '로그아웃' })
    .click()
  await expect(
    page.getByRole('navigation', { name: '주 메뉴' }).getByRole('link', {
      name: '로그인',
    }),
  ).toBeVisible()
  expect(supabase.requests.auth.some((request) => request.url.endsWith('/signup'))).toBe(
    true,
  )
  expect(supabase.requests.auth.some((request) => request.url.includes('/token?'))).toBe(
    true,
  )
  expect(supabase.requests.auth.some((request) => request.url.includes('/logout'))).toBe(
    true,
  )
})

test('TC-AUTH-004 | 로그인 실패 응답을 한국어 안내로 변환한다', async ({
  page,
  supabase,
}) => {
  supabase.signInFailure = true
  await page.goto('/auth')
  await page.getByLabel('이메일').fill('member@example.com')
  await page.getByLabel('비밀번호').fill('wrong-password')
  await page.locator('.auth-submit-button').click()

  await expect(page.getByRole('alert')).toHaveText(
    '이메일 또는 비밀번호를 확인해 주세요.',
  )
})

test('TC-REG-001 | 비로그인 사용자는 물품 등록 폼에 접근할 수 없다', async ({
  page,
}) => {
  await page.goto('/register')

  await expect(
    page.getByRole('heading', { name: '로그인이 필요합니다' }),
  ).toBeVisible()
  await expect(page.getByRole('link', { name: '로그인하기' })).toHaveAttribute(
    'href',
    '/auth',
  )
  await expect(page.locator('.register-form-card')).toHaveCount(0)
})

test('TC-REG-002 | 필수값과 양의 정수 요금을 검증하고 저장하지 않는다', async ({
  page,
  supabase,
}) => {
  await signIn(page)
  await page.goto('/register')
  await page.getByRole('button', { name: '물품 등록하기' }).click()
  await expect(page.getByText('물품명을 입력해 주세요.')).toBeVisible()
  await expect(page.getByText('카테고리를 선택해 주세요.')).toBeVisible()
  await expect(page.getByText('물품 상태를 선택해 주세요.')).toBeVisible()
  await expect(page.getByText('물품 이미지를 선택해 주세요.')).toBeVisible()

  await fillValidRegistration(page)
  const priceInput = page.getByLabel('1일 대여 요금')
  for (const invalidPrice of ['0', '-1', '1.5']) {
    await priceInput.fill(invalidPrice)
    await page.getByRole('button', { name: '물품 등록하기' }).click()
    await expect(page.getByText('1 이상의 정수를 입력해 주세요.')).toBeVisible()
  }

  expect(supabase.requests.storage).toHaveLength(0)
  expect(
    supabase.requests.rest.filter((request) => request.method === 'POST'),
  ).toHaveLength(0)
})

test('TC-REG-003 | 로그인 사용자는 유효한 물품을 등록할 수 있다', async ({
  page,
  supabase,
}) => {
  await signIn(page)
  await page.goto('/register')
  await fillValidRegistration(page)
  await page.getByLabel('1일 대여 요금').fill('1')
  await page.getByRole('button', { name: '물품 등록하기' }).click()

  await expect(page.getByRole('status')).toContainText(
    '물품이 성공적으로 등록되었습니다.',
  )
  expect(supabase.requests.storage).toHaveLength(1)
  const labItemInsert = supabase.requests.rest.find(
    (request) =>
      request.method === 'POST' &&
      new URL(request.url).pathname.endsWith('/lab_items'),
  )
  const rentalItemInsert = supabase.requests.rest.find(
    (request) =>
      request.method === 'POST' &&
      new URL(request.url).pathname.endsWith('/rental_items'),
  )
  expect(labItemInsert).toBeDefined()
  expect(rentalItemInsert).toBeDefined()
  const labItem = JSON.parse(labItemInsert?.body ?? '{}')
  const rentalItem = JSON.parse(rentalItemInsert?.body ?? '{}')
  expect(labItem).toMatchObject({
    owner_id: 'a6e2d445-8eed-471a-9c4a-9cb1da8fdb1a',
    item_name: 'CI 테스트 물품',
    category: '공구',
    condition: '양호',
    daily_price: 1,
  })
  expect(rentalItem).toMatchObject({
    item_id: labItem.id,
    item_name: 'CI 테스트 물품',
    category_id: 'TOOL',
    daily_price: 1,
  })

  await page.evaluate((itemId) => {
    localStorage.setItem('gakkai_wishlist', JSON.stringify([itemId]))
  }, rentalItem.item_id)
  await page.goto('/wishlist')
  await expect(page.getByText('CI 테스트 물품', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '대여 신청' }).click()
  await expect(page).toHaveURL('/rentals')
})

test('TC-REG-004 | Storage 업로드 실패와 DB 저장 실패를 안내한다', async ({
  page,
  supabase,
}) => {
  await signIn(page)
  await page.goto('/register')
  await fillValidRegistration(page)

  supabase.uploadFailure = true
  await page.getByRole('button', { name: '물품 등록하기' }).click()
  await expect(page.getByRole('alert')).toContainText(
    '이미지 업로드에 실패했습니다: mock upload failed',
  )
  expect(
    supabase.requests.rest.filter((request) => request.method === 'POST'),
  ).toHaveLength(0)

  supabase.uploadFailure = false
  supabase.insertFailure = true
  await page.getByRole('button', { name: '물품 등록하기' }).click()
  await expect(page.getByRole('alert')).toContainText(
    '물품 저장에 실패했습니다: mock database insert failed',
  )
  expect(supabase.requests.storage).toHaveLength(2)
  expect(
    supabase.requests.rest.filter(
      (request) =>
        request.method === 'POST' &&
        new URL(request.url).pathname.endsWith('/rental_items'),
    ),
  ).toHaveLength(1)
  expect(
    supabase.requests.rest.some(
      (request) =>
        request.method === 'DELETE' &&
        new URL(request.url).pathname.endsWith('/lab_items'),
    ),
  ).toBe(true)
  expect(supabase.labItems).toHaveLength(3)

  supabase.insertFailure = false
  supabase.labItemInsertFailure = true
  await page.getByRole('button', { name: '물품 등록하기' }).click()
  await expect(page.getByRole('alert')).toContainText(
    '대여용 물품 저장에 실패했습니다: mock lab item insert failed',
  )
  expect(supabase.requests.rest.filter(
    (request) =>
      request.method === 'POST' &&
      new URL(request.url).pathname.endsWith('/rental_items'),
  )).toHaveLength(1)
})
