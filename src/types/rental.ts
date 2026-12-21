export const rentalCategories = [
  '전체',
  '공구',
  '캠핑',
  '가전',
  '전자기기',
  '생활용품',
  '기타',
] as const
export const rentalDistances = [1, 2, 3, 4, 5] as const

export type RentalStatus = '대여가능' | '예약가능' | '대여중'
export type RentalCategoryFilter = (typeof rentalCategories)[number]
export type RentalCategory = Exclude<RentalCategoryFilter, '전체'>
export type RentalDistance = (typeof rentalDistances)[number] | 'all'
export type RentalIllustration = 'drill' | 'tent' | 'speaker' | 'mop'

export type SearchFilters = {
  keyword: string
  appliedKeyword: string
  category: RentalCategoryFilter
  distance: RentalDistance
}

export type Recommendation = {
  itemid: string
  category: RentalCategory
  neighborhood: string
  distance: string
  name: string
  description: string
  dailyPrice: string
  status: RentalStatus
  illustration: RentalIllustration
}

export type NearbyItem = {
  itemid: string
  category: RentalCategory
  neighborhood: string
  distanceKm: number | null
  name: string
  description: string
  dailyPrice: number
  status: RentalStatus
  illustration: RentalIllustration
  imageUrl?: string
}

export type RentalCardItem = {
  itemid: string
  category: RentalCategory
  neighborhood: string
  distance: string
  name: string
  description: string
  dailyPrice: string
  status: RentalStatus
  illustration: RentalIllustration
  imageUrl?: string
}

export type RentalCondition = '새 상품 수준' | '양호' | '사용감 있음'
export type LabItemCategory = '캠핑·레저' | '공구' | '생활용품' | '기타'

export type RentalDetailRecord = {
  itemid: string
  owner_id?: string | null
  item_name: string
  category_id: string
  description: string
  condition: RentalCondition
  daily_price: number
  image_url: string
  rental_status?: RentalStatus
  usage_precautions?: string
}

export type RentalPeriod = {
  startDate: string
  endDate: string
  rentalDays: number
}
