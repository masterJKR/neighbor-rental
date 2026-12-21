import type { Page, Route } from '@playwright/test'
import {
  authUserFixture,
  createSessionFixture,
  itemIds,
  labItemIds,
  rentalItems,
} from './fixtures'
import { mapToLabCategory } from '../../../src/utils/labItemCategory'

export type RentalItemRow = {
  item_id: string
  user_id?: string | null
  item_name: string
  category_id: string
  description: string
  condition: string
  daily_price: number
  image_url: string
}

type LabItemRow = {
  id: string
  owner_id: string
  item_name: string
  condition: string
  daily_price: number
  description: string
  image_url: string | null
  category: string
}

type LabRentalRow = {
  id: string
  item_id: string | undefined
  renter_id: string
  start_date: string
  end_date: string
  daily_price: number
  total_price: number
  status: string
  approved_at: string | null
  returned_at: string | null
  created_at: string
  lab_items: Pick<
    LabItemRow,
    'item_name' | 'image_url' | 'category' | 'owner_id'
  > | null
}

type RequestRecord = {
  method: string
  url: string
  body: string | null
}

export type SupabaseMockState = {
  items: RentalItemRow[]
  signInFailure: boolean
  failNextListRequest: boolean
  listFailures: number
  uploadFailure: boolean
  insertFailure: boolean
  rentalInsertFailure: boolean
  labDaysConflict: boolean
  rentalListFailure: boolean
  rentalReturnFailure: boolean
  labDaysDeleteFailure: boolean
  reviewInsertFailure: boolean
  reviewCheckFailure: boolean
  reviewListFailure: boolean
  signupWithSession: boolean
  labItemInsertFailure: boolean
  labItems: LabItemRow[]
  rentalApplications: LabRentalRow[]
  reviews: Record<string, unknown>[]
  labDays: Record<string, unknown>[]
  deletedRentalIds: string[]
  requests: {
    auth: RequestRecord[]
    rest: RequestRecord[]
    storage: RequestRecord[]
  }
  unexpectedRequests: string[]
  insertedRows: Record<string, unknown>[]
}

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'access-control-allow-headers': '*',
  'access-control-expose-headers': 'Content-Range, X-Total-Count',
}

function recordRequest(route: Route): RequestRecord {
  const request = route.request()
  return {
    method: request.method(),
    url: request.url(),
    body: request.postData(),
  }
}

async function fulfillJson(route: Route, status: number, body: unknown) {
  await route.fulfill({
    status,
    contentType: 'application/json',
    headers: CORS_HEADERS,
    body: JSON.stringify(body),
  })
}

async function fulfillOptions(route: Route) {
  await route.fulfill({ status: 204, headers: CORS_HEADERS, body: '' })
}

function parseInsertBody(route: Route, state: SupabaseMockState) {
  const body = route.request().postData()
  if (!body) return

  const parsed: unknown = JSON.parse(body)
  if (Array.isArray(parsed)) {
    for (const row of parsed) {
      if (row && typeof row === 'object' && !Array.isArray(row)) {
        state.insertedRows.push(row as Record<string, unknown>)
      }
    }
    return
  }
  if (typeof parsed === 'object' && parsed !== null) {
    state.insertedRows.push(parsed as Record<string, unknown>)
  }
}

function getItemIdFilter(url: URL) {
  const filter = url.searchParams.get('item_id')
  if (!filter) return null
  if (filter.startsWith('eq.')) return [filter.slice(3)]
  if (filter.startsWith('in.(') && filter.endsWith(')')) {
    return filter.slice(4, -1).split(',')
  }
  return null
}

async function handleRestRequest(route: Route, state: SupabaseMockState) {
  if (route.request().method() === 'OPTIONS') {
    await fulfillOptions(route)
    return
  }

  const request = recordRequest(route)
  state.requests.rest.push(request)
  const url = new URL(request.url)
  const path = url.pathname

  if (path.endsWith('/lab_items') && request.method === 'GET') {
    const filterValue = (column: string) => {
      const filter = url.searchParams.get(column)
      return filter?.startsWith('eq.') ? filter.slice(3) : null
    }
    const id = filterValue('id')
    const ownerId = filterValue('owner_id')
    const itemName = filterValue('item_name')
    const condition = filterValue('condition')
    const dailyPrice = filterValue('daily_price')
    const description = filterValue('description')
    const matchingItems = state.labItems.filter(
      (item) =>
        (!id || item.id === id) &&
        (!ownerId || item.owner_id === ownerId) &&
        (!itemName || item.item_name === itemName) &&
        (!condition || item.condition === condition) &&
        (!dailyPrice || String(item.daily_price) === dailyPrice) &&
        (!description || item.description === description),
    )
    if (
      route.request()
        .headers()
        .accept?.includes('application/vnd.pgrst.object+json')
    ) {
      if (matchingItems.length !== 1) {
        await fulfillJson(route, 406, {
          code: 'PGRST116',
          message: 'JSON object requested, multiple (or no) rows returned',
        })
        return
      }
      await fulfillJson(route, 200, matchingItems[0])
      return
    }
    await fulfillJson(
      route,
      200,
      matchingItems,
    )
    return
  }

  if (path.endsWith('/lab_items') && request.method === 'POST') {
    parseInsertBody(route, state)
    if (state.labItemInsertFailure) {
      await fulfillJson(route, 500, {
        code: 'CI_LAB_ITEM_INSERT_FAILURE',
        message: 'mock lab item insert failed',
        details: '',
        hint: '',
      })
      return
    }

    const body: unknown = JSON.parse(request.body ?? '{}')
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      await fulfillJson(route, 400, { message: 'invalid lab item payload' })
      return
    }
    const inserted = body as Record<string, unknown>
    state.labItems.push({
      id: String(inserted.id),
      owner_id: String(inserted.owner_id),
      item_name: String(inserted.item_name),
      condition: String(inserted.condition),
      daily_price: Number(inserted.daily_price),
      description: String(inserted.description),
      image_url: typeof inserted.image_url === 'string' ? inserted.image_url : null,
      category: String(inserted.category),
    })
    await route.fulfill({ status: 201, headers: CORS_HEADERS, body: '' })
    return
  }

  if (path.endsWith('/lab_items') && request.method === 'DELETE') {
    const idFilter = url.searchParams.get('id')
    const id = idFilter?.startsWith('eq.') ? idFilter.slice(3) : null
    if (id) {
      state.labItems = state.labItems.filter((item) => item.id !== id)
    }
    await route.fulfill({ status: 204, headers: CORS_HEADERS, body: '' })
    return
  }

  if (path.endsWith('/lab_rentals') && request.method === 'GET') {
    if (state.rentalListFailure) {
      state.rentalListFailure = false
      await fulfillJson(route, 500, {
        code: 'CI_RENTAL_LIST_FAILURE',
        message: 'mock rental list failed',
        details: '',
        hint: '',
      })
      return
    }

    const rentalFilter = url.searchParams.get('id')
    const rentalId = rentalFilter?.startsWith('eq.')
      ? rentalFilter.slice(3)
      : null
    const renterFilter = url.searchParams.get('renter_id')
    const renterId = renterFilter?.startsWith('eq.')
      ? renterFilter.slice(3)
      : null
    const itemFilter = url.searchParams.get('item_id')
    const itemId = itemFilter?.startsWith('eq.')
      ? itemFilter.slice(3)
      : null
    await fulfillJson(
      route,
      200,
      state.rentalApplications
        .filter(
          (rental) =>
            (!rentalId || rental.id === rentalId) &&
            (!renterId || rental.renter_id === renterId) &&
            (!itemId || rental.item_id === itemId),
        )
        .sort((left, right) => right.created_at.localeCompare(left.created_at)),
    )
    return
  }

  if (path.endsWith('/lab_reviews') && request.method === 'GET') {
    if (state.reviewListFailure) {
      state.reviewListFailure = false
      await fulfillJson(route, 500, {
        code: 'CI_REVIEW_LIST_FAILURE',
        message: 'mock review list failed',
        details: '',
        hint: '',
      })
      return
    }

    const rentalFilter = url.searchParams.get('rental_id')
    const rentalIds = rentalFilter?.startsWith('in.(')
      ? rentalFilter.slice(4, -1).split(',')
      : rentalFilter?.startsWith('eq.')
        ? [rentalFilter.slice(3)]
        : []
    await fulfillJson(
      route,
      200,
      state.reviews
        .filter((review) =>
          rentalIds.includes(String(review.rental_id)),
        )
        .sort((left, right) =>
          String(right.created_at ?? '').localeCompare(
            String(left.created_at ?? ''),
          ),
        ),
    )
    return
  }

  if (path.endsWith('/lab_rentals') && request.method === 'POST') {
    parseInsertBody(route, state)
    if (state.rentalInsertFailure) {
      await fulfillJson(route, 500, {
        code: 'CI_RENTAL_INSERT_FAILURE',
        message: 'mock rental insert failed',
        details: '',
        hint: '',
      })
      return
    }

    const body: unknown = JSON.parse(request.body ?? '{}')
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      await fulfillJson(route, 400, { message: 'invalid rental payload' })
      return
    }
    const inserted = body as Record<string, unknown>
    const id = 'a4cc1a93-7536-41d1-8438-8a215b70d74c'
    const labItem =
      state.labItems.find((item) => item.id === inserted.item_id) ?? null
    state.rentalApplications.push({
      id,
      item_id: String(inserted.item_id),
      renter_id: String(inserted.renter_id),
      start_date: String(inserted.start_date),
      end_date: String(inserted.end_date),
      daily_price: Number(inserted.daily_price),
      total_price: Number(inserted.total_price),
      status: String(inserted.status),
      approved_at:
        typeof inserted.approved_at === 'string' ? inserted.approved_at : null,
      returned_at:
        typeof inserted.returned_at === 'string' ? inserted.returned_at : null,
      created_at: new Date().toISOString(),
      lab_items: labItem
        ? {
            item_name: labItem.item_name,
            image_url: labItem.image_url,
            category: labItem.category,
            owner_id: labItem.owner_id,
          }
        : null,
    })
    await fulfillJson(route, 201, { id })
    return
  }

  if (path.endsWith('/lab_rentals') && request.method === 'PATCH') {
    if (state.rentalReturnFailure) {
      await fulfillJson(route, 500, {
        code: 'CI_RENTAL_RETURN_FAILURE',
        message: 'mock rental return failed',
        details: '',
        hint: '',
      })
      return
    }

    const idFilter = url.searchParams.get('id')
    const rentalId = idFilter?.startsWith('eq.') ? idFilter.slice(3) : null
    const renterFilter = url.searchParams.get('renter_id')
    const renterId = renterFilter?.startsWith('eq.')
      ? renterFilter.slice(3)
      : null
    const statusFilter = url.searchParams.get('status')
    const allowedStatuses = statusFilter?.startsWith('in.(')
      ? statusFilter.slice(4, -1).replace(/[()"]/g, '').split(',')
      : []
    const body = JSON.parse(request.body ?? '{}') as Record<string, unknown>
    const rental = state.rentalApplications.find(
      (row) =>
        row.id === rentalId &&
        row.renter_id === renterId &&
        allowedStatuses.includes(row.status),
    )
    if (rental) {
      rental.status = String(body.status)
      rental.returned_at =
        typeof body.returned_at === 'string' ? body.returned_at : null
    }
    await fulfillJson(route, 200, rental ? [{ id: rental.id }] : [])
    return
  }

  if (path.endsWith('/lab_rentals') && request.method === 'DELETE') {
    const rentalFilter = url.searchParams.get('id')
    const rentalId = rentalFilter?.startsWith('eq.')
      ? rentalFilter.slice(3)
      : null
    if (rentalId) {
      state.deletedRentalIds.push(rentalId)
      state.rentalApplications = state.rentalApplications.filter(
        (rental) => rental.id !== rentalId,
      )
    }
    await route.fulfill({ status: 204, headers: CORS_HEADERS, body: '' })
    return
  }

  if (path.endsWith('/lab_days') && request.method === 'POST') {
    parseInsertBody(route, state)
    if (state.labDaysConflict) {
      await fulfillJson(route, 409, {
        code: '23505',
        message: 'duplicate key value violates unique constraint',
        details: '',
        hint: '',
      })
      return
    }
    const body: unknown = JSON.parse(request.body ?? '[]')
    if (Array.isArray(body)) {
      for (const row of body) {
        if (typeof row === 'object' && row !== null && !Array.isArray(row)) {
          state.labDays.push(row as Record<string, unknown>)
        }
      }
    }
    await route.fulfill({ status: 201, headers: CORS_HEADERS, body: '' })
    return
  }

  if (path.endsWith('/lab_days') && request.method === 'DELETE') {
    if (state.labDaysDeleteFailure) {
      await fulfillJson(route, 500, {
        code: 'CI_LAB_DAYS_DELETE_FAILURE',
        message: 'mock lab days delete failed',
        details: '',
        hint: '',
      })
      return
    }
    const rentalFilter = url.searchParams.get('rental_id')
    const rentalId = rentalFilter?.startsWith('eq.')
      ? rentalFilter.slice(3)
      : null
    if (rentalId) {
      state.labDays = state.labDays.filter(
        (day) => day.rental_id !== rentalId,
      )
    }
    await route.fulfill({ status: 204, headers: CORS_HEADERS, body: '' })
    return
  }

  if (path.endsWith('/lab_reviews') && request.method === 'POST') {
    parseInsertBody(route, state)
    if (state.reviewCheckFailure) {
      await fulfillJson(route, 400, {
        code: '23514',
        message: 'new row violates check constraint lab_reviews_check',
        details: '',
        hint: '',
      })
      return
    }
    if (state.reviewInsertFailure) {
      await fulfillJson(route, 500, {
        code: 'CI_REVIEW_INSERT_FAILURE',
        message: 'mock review insert failed',
        details: '',
        hint: '',
      })
      return
    }
    const body = JSON.parse(request.body ?? '{}') as Record<string, unknown>
    const duplicate = state.reviews.some(
      (review) =>
        review.rental_id === body.rental_id &&
        review.author_id === body.author_id,
    )
    if (duplicate) {
      await fulfillJson(route, 409, {
        code: '23505',
        message: 'duplicate key value violates unique constraint',
        details: '',
        hint: '',
      })
      return
    }
    state.reviews.push(body)
    await route.fulfill({ status: 201, headers: CORS_HEADERS, body: '' })
    return
  }

  if (path.endsWith('/rental_items') && request.method === 'GET') {
    if (!getItemIdFilter(url) && state.failNextListRequest) {
      state.failNextListRequest = false
      state.listFailures += 1
      await fulfillJson(route, 500, {
        code: 'CI_TEMPORARY_FAILURE',
        message: 'temporary failure',
        details: '',
        hint: '',
      })
      return
    }

    const itemIds = getItemIdFilter(url)
    if (itemIds?.length === 1 && url.searchParams.get('item_id')?.startsWith('eq.')) {
      const item = state.items.find((row) => row.item_id === itemIds[0])
      await fulfillJson(route, 200, item ?? null)
      return
    }
    if (itemIds) {
      await fulfillJson(
        route,
        200,
        state.items.filter((row) => itemIds.includes(row.item_id)),
      )
      return
    }

    await fulfillJson(route, 200, state.items)
    return
  }

  if (path.endsWith('/rental_items') && request.method === 'POST') {
    parseInsertBody(route, state)
    if (state.insertFailure) {
      await fulfillJson(route, 500, {
        code: 'CI_INSERT_FAILURE',
        message: 'mock database insert failed',
        details: '',
        hint: '',
      })
      return
    }
    const body: unknown = JSON.parse(request.body ?? '{}')
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      await fulfillJson(route, 400, { message: 'invalid rental item payload' })
      return
    }
    const inserted = body as Record<string, unknown>
    state.items.push({
      item_id: String(inserted.item_id),
      user_id: typeof inserted.user_id === 'string' ? inserted.user_id : null,
      item_name: String(inserted.item_name),
      category_id: String(inserted.category_id),
      description: String(inserted.description),
      condition: String(inserted.condition),
      daily_price: Number(inserted.daily_price),
      image_url: String(inserted.image_url),
    })
    await route.fulfill({ status: 201, headers: CORS_HEADERS, body: '' })
    return
  }

  state.unexpectedRequests.push(`${request.method} ${request.url}`)
  await route.abort()
}

async function handleAuthRequest(route: Route, state: SupabaseMockState) {
  if (route.request().method() === 'OPTIONS') {
    await fulfillOptions(route)
    return
  }

  const request = recordRequest(route)
  state.requests.auth.push(request)
  const url = new URL(request.url)
  const path = url.pathname

  if (path.endsWith('/signup') && request.method === 'POST') {
    const signupResponse = state.signupWithSession
      ? createSessionFixture()
      : authUserFixture
    await fulfillJson(route, 200, signupResponse)
    return
  }
  if (path.endsWith('/token') && request.method === 'POST') {
    if (state.signInFailure && url.searchParams.get('grant_type') === 'password') {
      await fulfillJson(route, 400, {
        code: 'invalid_credentials',
        message: 'Invalid login credentials',
      })
      return
    }
    await fulfillJson(route, 200, createSessionFixture())
    return
  }
  if (path.endsWith('/logout') && request.method === 'POST') {
    await route.fulfill({
      status: 200,
      headers: CORS_HEADERS,
      contentType: 'application/json',
      body: '{}',
    })
    return
  }
  if (path.endsWith('/user') && request.method === 'GET') {
    await fulfillJson(route, 200, authUserFixture)
    return
  }

  state.unexpectedRequests.push(`${request.method} ${request.url}`)
  await route.abort()
}

async function handleStorageRequest(route: Route, state: SupabaseMockState) {
  if (route.request().method() === 'OPTIONS') {
    await fulfillOptions(route)
    return
  }

  const request = recordRequest(route)
  state.requests.storage.push(request)
  if (
    request.method === 'POST' &&
    new URL(request.url).pathname.includes('/object/rental-images/')
  ) {
    if (state.uploadFailure) {
      await fulfillJson(route, 400, {
        statusCode: '400',
        error: 'mock upload failed',
        message: 'mock upload failed',
      })
      return
    }
    await fulfillJson(route, 200, {
      Key: 'rental-images/ci-item.png',
      Id: 'ci-mock-storage-object',
      path: 'ci-item.png',
    })
    return
  }
  if (
    request.method === 'GET' &&
    new URL(request.url).pathname.includes('/object/public/rental-images/')
  ) {
    await route.fulfill({
      status: 200,
      contentType: 'image/svg+xml',
      headers: CORS_HEADERS,
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"></svg>',
    })
    return
  }

  state.unexpectedRequests.push(`${request.method} ${request.url}`)
  await route.abort()
}

export async function installSupabaseMocks(page: Page): Promise<SupabaseMockState> {
  const labItemIdByRentalItemId: Record<string, string> = {
    [itemIds.tool]: labItemIds.tool,
    [itemIds.electronics]: labItemIds.electronics,
    [itemIds.camping]: labItemIds.camping,
  }
  const state: SupabaseMockState = {
    items: rentalItems.map((item) => ({ ...item })),
    labItems: rentalItems.map((item) => ({
      id: labItemIdByRentalItemId[item.item_id] ?? item.item_id,
      owner_id: item.user_id ?? authUserFixture.id,
      item_name: item.item_name,
      condition: item.condition,
      daily_price: item.daily_price,
      description: item.description,
      image_url: item.image_url,
      category: mapToLabCategory(item.category_id),
    })),
    rentalApplications: [],
    reviews: [],
    labDays: [],
    deletedRentalIds: [],
    signInFailure: false,
    failNextListRequest: false,
    listFailures: 0,
    uploadFailure: false,
    insertFailure: false,
    rentalInsertFailure: false,
    labDaysConflict: false,
    rentalListFailure: false,
    rentalReturnFailure: false,
    labDaysDeleteFailure: false,
    reviewInsertFailure: false,
    reviewCheckFailure: false,
    reviewListFailure: false,
    signupWithSession: false,
    labItemInsertFailure: false,
    requests: { auth: [], rest: [], storage: [] },
    unexpectedRequests: [],
    insertedRows: [],
  }

  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (
      url.hostname === '127.0.0.1' ||
      url.hostname === 'localhost' ||
      url.protocol === 'data:' ||
      url.protocol === 'blob:'
    ) {
      await route.continue()
      return
    }

    state.unexpectedRequests.push(route.request().url())
    await route.abort()
  })

  await page.route('**/auth/v1/**', (route) => handleAuthRequest(route, state))
  await page.route('**/rest/v1/**', (route) => handleRestRequest(route, state))
  await page.route('**/storage/v1/**', (route) => handleStorageRequest(route, state))
  await page.route('https://ci-images.invalid/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'image/svg+xml',
      headers: CORS_HEADERS,
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"></svg>',
    }),
  )
  await page.route('https://fonts.googleapis.com/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/css',
      headers: CORS_HEADERS,
      body: '',
    }),
  )

  return state
}

export async function mockImageFailure(page: Page, imageUrl: string) {
  await page.route(imageUrl, (route) =>
    route.fulfill({ status: 404, body: '' }),
  )
}
