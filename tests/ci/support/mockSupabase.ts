import type { Page, Route } from '@playwright/test'
import { authUserFixture, createSessionFixture, rentalItems } from './fixtures'

export type RentalItemRow = {
  item_id: string
  item_name: string
  category_id: string
  description: string
  condition: string
  daily_price: number
  image_url: string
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
  signupWithSession: boolean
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

  state.unexpectedRequests.push(`${request.method} ${request.url}`)
  await route.abort()
}

export async function installSupabaseMocks(page: Page): Promise<SupabaseMockState> {
  const state: SupabaseMockState = {
    items: rentalItems.map((item) => ({ ...item })),
    signInFailure: false,
    failNextListRequest: false,
    listFailures: 0,
    uploadFailure: false,
    insertFailure: false,
    signupWithSession: false,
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
