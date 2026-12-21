import { Buffer } from 'node:buffer'
import type { RentalItemRow } from './mockSupabase'

export const itemIds = {
  tool: 'e1cc1a93-7536-41d1-8438-8a215b70d74c',
  electronics: 'e2cc1a93-7536-41d1-8438-8a215b70d74c',
  camping: 'e3cc1a93-7536-41d1-8438-8a215b70d74c',
} as const

export const labItemIds = {
  tool: 'd1cc1a93-7536-41d1-8438-8a215b70d74c',
  electronics: 'd2cc1a93-7536-41d1-8438-8a215b70d74c',
  camping: 'd3cc1a93-7536-41d1-8438-8a215b70d74c',
} as const

const fixtureOwnerId = 'b6e2d445-8eed-471a-9c4a-9cb1da8fdb1a'
const imageUrl = (name: string) => `https://ci-images.invalid/${name}.svg`

export const rentalItems: RentalItemRow[] = [
  {
    item_id: itemIds.tool,
    user_id: fixtureOwnerId,
    item_name: '전동드릴',
    category_id: 'TOOL',
    description: '가정용 수리와 조립에 쓰는 전동드릴',
    condition: '양호',
    daily_price: 5000,
    image_url: imageUrl('tool'),
  },
  {
    item_id: itemIds.electronics,
    user_id: fixtureOwnerId,
    item_name: '블루투스 스피커',
    category_id: 'ELECTRONICS',
    description: '휴대용 블루투스 스피커',
    condition: '새 상품 수준',
    daily_price: 3000,
    image_url: imageUrl('electronics'),
  },
  {
    item_id: itemIds.camping,
    user_id: fixtureOwnerId,
    item_name: '캠핑 텐트',
    category_id: 'CAMPING',
    description: '2인용 경량 캠핑 텐트',
    condition: '사용감 있음',
    daily_price: 8000,
    image_url: imageUrl('camping'),
  },
]

export const authUserFixture = {
  id: 'a6e2d445-8eed-471a-9c4a-9cb1da8fdb1a',
  aud: 'authenticated',
  role: 'authenticated',
  email: 'member@example.com',
  app_metadata: { provider: 'email', providers: ['email'] },
  user_metadata: {},
  identities: [],
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
}

export function createSessionFixture() {
  const expiresAt = Math.floor(Date.now() / 1000) + 3600
  return {
    access_token: 'ci-mock-access-token',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: expiresAt,
    refresh_token: 'ci-mock-refresh-token',
    user: authUserFixture,
  }
}

export const imageFileFixture = {
  name: 'ci-item.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lQUAAAAASUVORK5CYII=',
    'base64',
  ),
}
