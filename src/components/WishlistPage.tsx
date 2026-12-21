import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { useWishlist } from '../context/useWishlist'
import type { RentalDetailRecord, RentalPeriod } from '../types/rental'
import {
  addDaysToDateInput,
  calculateRentalDays,
  findRentalDetail,
  formatWon,
  getTodayDateInputValue,
  mapRentalItemRow,
  type RentalItemRow,
} from '../utils/rentalDetails'
import { isUuid } from '../utils/uuid'
import { getErrorMessage } from '../utils/errorMessage'
import Footer from './Footer'
import Header from './Header'
import ProductDetailImage from './ProductDetailImage'

function isDuplicateDayError(error: unknown) {
  if (typeof error !== 'object' || error === null) return false
  const detail = error as { code?: unknown; message?: unknown }
  return (
    detail.code === '23505' ||
    (typeof detail.message === 'string' &&
      /duplicate key|unique constraint/i.test(detail.message))
  )
}

type LabItemMatch = {
  id: string
  owner_id: string
  item_name: string
  condition: string
  daily_price: number
  description: string
}

export default function WishlistPage() {
  const { error, itemIds, rentalPeriods, removeItem, setRentalPeriod } =
    useWishlist()
  const [databaseItems, setDatabaseItems] = useState<RentalDetailRecord[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [retryCount, setRetryCount] = useState(0)
  const staticItemIds = itemIds.filter((itemId) => findRentalDetail(itemId))
  const databaseItemIds = useMemo(
    () => itemIds.filter((itemId) => !findRentalDetail(itemId)),
    [itemIds],
  )

  useEffect(() => {
    let isCurrent = true
    const loadDatabaseItems = async () => {
      if (databaseItemIds.length === 0) {
        setDatabaseItems([])
        setLoadError(null)
        setIsLoading(false)
        return
      }

      setIsLoading(true)
      setLoadError(null)
      try {
        const { supabaseClient } = await import('../lib/supabseClient')
        const { data, error: queryError } = await supabaseClient
          .from('rental_items')
          .select('*')
          .in('item_id', databaseItemIds)

        if (queryError) throw queryError
        if (isCurrent) {
          setDatabaseItems((data as RentalItemRow[]).map(mapRentalItemRow))
        }
      } catch (loadFailure) {
        if (isCurrent) {
          const message = getErrorMessage(loadFailure)
          setLoadError(
            message
              ? `희망 목록을 불러오지 못했습니다: ${message}`
              : '희망 목록을 불러오지 못했습니다. 다시 시도해 주세요.',
          )
        }
      } finally {
        if (isCurrent) setIsLoading(false)
      }
    }

    void Promise.resolve().then(loadDatabaseItems)
    return () => {
      isCurrent = false
    }
  }, [databaseItemIds, retryCount])

  const databaseItemsById = new Map(
    databaseItems.map((item) => [item.itemid, item]),
  )
  const savedItems = itemIds
    .map((itemId) => findRentalDetail(itemId) ?? databaseItemsById.get(itemId))
    .filter((item): item is RentalDetailRecord => item !== undefined)
  const hasSavedIds = staticItemIds.length + databaseItemIds.length > 0

  return (
    <>
      <Header />
      <main className="wishlist-page">
        <div className="wishlist-page-inner">
          <div className="wishlist-page-heading">
            <p className="section-eyebrow">MY WISHLIST</p>
            <h1 className="product-detail-title">희망 목록</h1>
            <p>저장한 물품 {savedItems.length}개</p>
          </div>
          {error && (
            <p className="wishlist-storage-error" role="alert">
              {error}
            </p>
          )}
          {loadError && (
            <div className="wishlist-storage-error" role="alert">
              <p>{loadError}</p>
              <button
                className="product-detail-back"
                type="button"
                onClick={() => setRetryCount((count) => count + 1)}
              >
                다시 시도
              </button>
            </div>
          )}
          {isLoading ? (
            <p className="wishlist-empty" role="status">
              희망 목록을 불러오는 중...
            </p>
          ) : !hasSavedIds ? (
            <p className="wishlist-empty">아직 희망 목록에 담긴 물품이 없습니다.</p>
          ) : savedItems.length === 0 && !loadError ? (
            <p className="wishlist-empty">저장된 물품 정보를 찾을 수 없습니다.</p>
          ) : (
            <ul className="wishlist-list">
              {savedItems.map((item) => (
                <li key={item.itemid}>
                  <div className="wishlist-item-row">
                    <Link
                      className="wishlist-item-link"
                      to={`/items/${encodeURIComponent(item.itemid)}`}
                    >
                      <ProductDetailImage item={item} variant="thumbnail" />
                      <strong>{item.item_name}</strong>
                    </Link>
                    <WishlistRentalRequest
                      item={item}
                      period={rentalPeriods[item.itemid]}
                      onPeriodChange={(period) =>
                        setRentalPeriod(item.itemid, period)
                      }
                      onRemove={() => removeItem(item.itemid)}
                    />
                    <button
                      className="wishlist-remove-button"
                      type="button"
                      onClick={() => removeItem(item.itemid)}
                    >
                      삭제
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <Link className="product-detail-back" to="/#items">
            목록으로
          </Link>
        </div>
      </main>
      <Footer />
    </>
  )
}

function WishlistRentalRequest({
  item,
  period,
  onPeriodChange,
  onRemove,
}: {
  item: RentalDetailRecord
  period?: RentalPeriod
  onPeriodChange: (period: RentalPeriod | null) => void
  onRemove: () => boolean
}) {
  const { isLoading: isAuthLoading, user } = useAuth()
  const navigate = useNavigate()
  const today = getTodayDateInputValue()
  const defaultEndDate = addDaysToDateInput(today, 2) ?? today
  const [startDate, setStartDate] = useState(
    () => period?.startDate ?? today,
  )
  const [endDate, setEndDate] = useState(
    () => period?.endDate ?? defaultEndDate,
  )
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const submissionInProgress = useRef(false)
  const rentalDays = calculateRentalDays(startDate, endDate)
  const validRentalPeriod = rentalDays !== null && startDate >= today
  const canResolveLabItem = Boolean(item.owner_id)

  const updatePeriod = (nextStartDate: string, nextEndDate: string) => {
    const days = calculateRentalDays(nextStartDate, nextEndDate)
    onPeriodChange(
      days !== null && nextStartDate >= today
        ? {
            startDate: nextStartDate,
            endDate: nextEndDate,
            rentalDays: days,
          }
        : null,
    )
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submissionInProgress.current) return
    setError(null)

    if (!user) {
      navigate('/auth')
      return
    }
    if (!item.owner_id) {
      setError('rental_items.user_id가 없어 lab_items.owner_id와 연결할 수 없습니다.')
      return
    }
    if (!validRentalPeriod || rentalDays === null) {
      setError('대여 기간은 오늘 이후부터 1일 이상 30일 이하로 선택해 주세요.')
      return
    }

    submissionInProgress.current = true
    setIsSubmitting(true)
    try {
      const { supabaseClient } = await import('../lib/supabseClient')
      const labItemColumns =
        'id, owner_id, item_name, condition, daily_price, description'
      let matchedItems: LabItemMatch[] = []

      if (isUuid(item.itemid)) {
        const { data: linkedLabItems, error: linkedItemError } =
          await supabaseClient
            .from('lab_items')
            .select(labItemColumns)
            .eq('id', item.itemid)
            .eq('owner_id', item.owner_id)

        if (linkedItemError) {
          throw new Error(
            `대여 물품을 확인하지 못했습니다: ${linkedItemError.message}`,
          )
        }
        matchedItems = (linkedLabItems as LabItemMatch[] | null) ?? []
      }

      if (matchedItems.length === 0) {
        const { data: matchingLabItems, error: itemError } = await supabaseClient
          .from('lab_items')
          .select(labItemColumns)
          .eq('owner_id', item.owner_id)
          .eq('item_name', item.item_name)
          .eq('condition', item.condition)
          .eq('daily_price', item.daily_price)
          .eq('description', item.description)

        if (itemError) {
          throw new Error(`대여 물품을 확인하지 못했습니다: ${itemError.message}`)
        }
        matchedItems = (matchingLabItems as LabItemMatch[] | null) ?? []
      }

      if (matchedItems.length === 0) {
        throw new Error(
          '대응하는 lab_items 물품이 없습니다. 기존 물품은 DB 동기화가 필요합니다.',
        )
      }
      if (matchedItems.length > 1) {
        throw new Error(
          '동일한 정보의 lab_items 물품이 여러 개라 정확한 대상을 확인할 수 없습니다.',
        )
      }

      const labItem = matchedItems[0]
      if (
        labItem.owner_id !== item.owner_id ||
        labItem.item_name !== item.item_name ||
        labItem.condition !== item.condition ||
        labItem.daily_price !== item.daily_price ||
        labItem.description !== item.description
      ) {
        throw new Error(
          '물품 정보가 변경되었습니다. 희망 목록을 새로고침한 뒤 다시 신청해 주세요.',
        )
      }
      if (!isUuid(labItem.id)) {
        throw new Error('lab_items.id가 올바른 UUID 형식이 아닙니다.')
      }

      const dailyPrice = Number(labItem.daily_price)
      const totalPrice = dailyPrice * rentalDays
      if (!Number.isSafeInteger(dailyPrice) || dailyPrice < 1) {
        throw new Error('물품의 1일 대여 요금이 올바르지 않습니다.')
      }
      if (dailyPrice !== item.daily_price) {
        throw new Error(
          '물품 요금이 변경되었습니다. 희망 목록을 새로고침한 뒤 다시 신청해 주세요.',
        )
      }
      if (!Number.isSafeInteger(totalPrice)) {
        throw new Error('대여 요금이 안전한 계산 범위를 초과했습니다.')
      }

      const useDays = Array.from({ length: rentalDays }, (_, offset) => {
        const useDay = addDaysToDateInput(startDate, offset)
        if (!useDay) throw new Error('대여 날짜를 계산하지 못했습니다.')
        return useDay
      })

      const {
        data: rental,
        error: rentalError,
      } = await supabaseClient
        .from('lab_rentals')
        .insert({
          item_id: labItem.id,
          renter_id: user.id,
          start_date: startDate,
          end_date: endDate,
          daily_price: dailyPrice,
          total_price: totalPrice,
          status: 'APPROVED',
          approved_at: new Date().toISOString(),
        })
        .select('id')
        .single()

      if (rentalError) {
        throw new Error(`대여 신청을 저장하지 못했습니다: ${rentalError.message}`)
      }
      if (typeof rental?.id !== 'string' || rental.id.length === 0) {
        throw new Error('대여 신청 ID를 확인하지 못했습니다.')
      }

      const rentalDaysToInsert = useDays.map((useDay) => ({
        item_id: labItem.id,
        use_day: useDay,
        rental_id: rental.id,
      }))

      let daysError: unknown = null
      try {
        const result = await supabaseClient
          .from('lab_days')
          .insert(rentalDaysToInsert)
        daysError = result.error
      } catch (requestError) {
        daysError = requestError
      }

      if (daysError) {
        const { error: rollbackError } = await supabaseClient
          .from('lab_rentals')
          .delete()
          .eq('id', rental.id)

        if (rollbackError) {
          throw new Error(
            `대여 날짜를 예약하지 못했고 신청 기록도 자동 취소하지 못했습니다. 날짜 오류: ${getErrorMessage(daysError) ?? '알 수 없는 오류'}. 취소 오류: ${rollbackError.message}`,
          )
        }
        if (isDuplicateDayError(daysError)) {
          throw new Error('이미 대여 중인 날짜가 포함되어 있습니다.')
        }
        throw new Error(
          `대여 날짜를 저장하지 못해 신청을 취소했습니다: ${getErrorMessage(daysError) ?? '알 수 없는 오류'}`,
        )
      }

      onPeriodChange(null)
      let wishlistItemRemoved = false
      try {
        wishlistItemRemoved = onRemove()
      } catch {
        wishlistItemRemoved = false
      }
      navigate('/rentals', {
        state: {
          notice: wishlistItemRemoved
            ? '대여 신청이 완료되었습니다.'
            : '대여 신청은 완료되었지만 희망 목록에서 항목을 제거하지 못했습니다.',
        },
      })
    } catch (requestError) {
      const message = getErrorMessage(requestError)
      setError(
        message
          ? `대여 신청 실패: ${message}`
          : '대여 신청 중 오류가 발생했습니다. 다시 시도해 주세요.',
      )
    } finally {
      submissionInProgress.current = false
      setIsSubmitting(false)
    }
  }

  return (
    <form
      className="wishlist-rental-request"
      aria-label={`${item.item_name} 대여 신청`}
      onSubmit={handleSubmit}
    >
      <div className="wishlist-rental-fields">
        <label>
          <span>대여 시작일</span>
          <input
            aria-label={`${item.item_name} 대여 시작일`}
            min={today}
            type="date"
            value={startDate}
            disabled={isSubmitting}
            onChange={(event) => {
              const nextStartDate = event.target.value
              setStartDate(nextStartDate)
              setError(null)
              updatePeriod(nextStartDate, endDate)
            }}
          />
        </label>
        <label>
          <span>반납 예정일</span>
          <input
            aria-label={`${item.item_name} 반납 예정일`}
            min={startDate || today}
            max={addDaysToDateInput(startDate, 29)}
            type="date"
            value={endDate}
            disabled={isSubmitting}
            onChange={(event) => {
              const nextEndDate = event.target.value
              setEndDate(nextEndDate)
              setError(null)
              updatePeriod(startDate, nextEndDate)
            }}
          />
        </label>
      </div>
      <div className="wishlist-rental-estimate" aria-live="polite">
        <span>예상 대여료</span>
        {validRentalPeriod && rentalDays !== null ? (
          <strong>
            {formatWon(item.daily_price * rentalDays)}
            <small>{rentalDays}일 · 1일 {formatWon(item.daily_price)}</small>
          </strong>
        ) : (
          <span className="wishlist-rental-invalid" role="alert">
            1일 이상 30일 이하로 선택해 주세요.
          </span>
        )}
      </div>
      {!canResolveLabItem && (
        <p className="wishlist-rental-error" role="status">
          이 물품은 소유자 정보가 없어 lab_items.owner_id와 연결할 수 없습니다.
        </p>
      )}
      {!isAuthLoading && !user && (
        <p className="wishlist-rental-login">
          대여 신청은 <Link to="/auth">로그인</Link> 후 이용할 수 있습니다.
        </p>
      )}
      {error && (
        <p className="wishlist-rental-error" role="alert">
          {error}
        </p>
      )}
      <button
        className="wishlist-apply-button"
        type="submit"
        disabled={
          isSubmitting ||
          isAuthLoading ||
          !user ||
          !canResolveLabItem ||
          !validRentalPeriod
        }
      >
        {isSubmitting ? '처리 중...' : '대여 신청'}
      </button>
    </form>
  )
}
