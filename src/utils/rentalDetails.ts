import itemsData from '../data/items.json'
import type {
  RentalCondition,
  RentalDetailRecord,
  RentalIllustration,
  RentalStatus,
} from '../types/rental'

function isRentalCondition(value: string): value is RentalCondition {
  return value === '새 상품 수준' || value === '양호' || value === '사용감 있음'
}

function isRentalStatus(value: string): value is RentalStatus {
  return value === '대여가능' || value === '예약가능' || value === '대여중'
}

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

export function mapRentalItemRow(row: RentalItemRow): RentalDetailRecord {
  if (!isRentalCondition(row.condition)) {
    throw new Error(`Unknown rental condition: ${row.condition}`)
  }

  return {
    itemid: row.item_id,
    owner_id: row.user_id ?? null,
    item_name: row.item_name,
    category_id: row.category_id,
    description: row.description,
    condition: row.condition,
    daily_price: row.daily_price,
    image_url: row.image_url,
  }
}

export const rentalDetailItems: RentalDetailRecord[] = itemsData.items.map(
  (item) => {
    const condition = item.condition
    const rentalStatus = item.rental_status

    if (!isRentalCondition(condition)) {
      throw new Error(`Unknown rental condition: ${condition}`)
    }
    if (!isRentalStatus(rentalStatus)) {
      throw new Error(`Unknown rental status: ${rentalStatus}`)
    }
    if (item.usage_precautions.trim() === '') {
      throw new Error(`Missing usage precautions for ${item.itemid}`)
    }

    return { ...item, condition, rental_status: rentalStatus }
  },
)

const categoryLabels: Record<string, string> = {
  TOOL: '공구',
  CAMPING: '캠핑',
  APPLIANCE: '가전',
  ELECTRONICS: '전자기기',
  HOME: '생활용품',
  ETC: '기타',
}

const categoryIllustrations: Record<string, RentalIllustration> = {
  TOOL: 'drill',
  CAMPING: 'tent',
  ELECTRONICS: 'speaker',
  HOME: 'mop',
}

export function findRentalDetail(itemid: string | undefined) {
  return rentalDetailItems.find((item) => item.itemid === itemid)
}

export function getRentalCategoryLabel(categoryId: string) {
  return categoryLabels[categoryId] ?? categoryId
}

export function getRentalIllustration(categoryId: string): RentalIllustration {
  return categoryIllustrations[categoryId] ?? 'drill'
}

export function formatWon(amount: number) {
  return `${amount.toLocaleString('ko-KR')}원`
}

function parseDateInput(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null

  const year = Number(match[1])
  const month = Number(match[2]) - 1
  const day = Number(match[3])
  const timestamp = Date.UTC(year, month, day)
  const date = new Date(timestamp)

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month ||
    date.getUTCDate() !== day
  ) {
    return null
  }

  return timestamp
}

export function calculateRentalDays(startDate: string, endDate: string) {
  const start = parseDateInput(startDate)
  const end = parseDateInput(endDate)
  if (start === null || end === null || end < start) return null

  const days = (end - start) / 86_400_000 + 1
  return Number.isInteger(days) && days <= 30 ? days : null
}

export function getTodayDateInputValue() {
  const today = new Date()
  const year = today.getFullYear()
  const month = String(today.getMonth() + 1).padStart(2, '0')
  const day = String(today.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

export function addDaysToDateInput(value: string, days: number) {
  const timestamp = parseDateInput(value)
  if (timestamp === null) return undefined

  return new Date(timestamp + days * 86_400_000).toISOString().slice(0, 10)
}

export function formatRentalDate(value: string) {
  return value.replaceAll('-', '.')
}
