import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import type { RentalDetailRecord, RentalPeriod } from '../types/rental'
import { useWishlist } from '../context/useWishlist'
import { getListReturnPath } from '../utils/navigation'
import { getErrorMessage } from '../utils/errorMessage'
import {
  getRentalCategoryLabel,
  mapRentalItemRow,
  type RentalItemRow,
} from '../utils/rentalDetails'
import { isUuid } from '../utils/uuid'
import Footer from './Footer'
import Header from './Header'
import ProductDetailImage from './ProductDetailImage'
import ProductDetailInfo from './ProductDetailInfo'
import RentalCostCalculator from './RentalCostCalculator'

type ItemReview = {
  rental_id: string
  author_id: string
  rating: number
  body: string
  created_at: string
}

async function findLabItemId(item: RentalDetailRecord) {
  const { supabaseClient } = await import('../lib/supabseClient')

  if (isUuid(item.itemid)) {
    const { data, error } = await supabaseClient
      .from('lab_items')
      .select('id')
      .eq('id', item.itemid)
      .maybeSingle()

    if (error) throw error
    if (data?.id && isUuid(data.id)) return data.id
  }

  if (!item.owner_id || !isUuid(item.owner_id)) return null

  const { data, error } = await supabaseClient
    .from('lab_items')
    .select('id')
    .eq('owner_id', item.owner_id)
    .eq('item_name', item.item_name)
    .eq('condition', item.condition)
    .eq('daily_price', item.daily_price)
    .eq('description', item.description)

  if (error) throw error
  const matches = (data as { id: string }[] | null) ?? []
  if (matches.length > 1) {
    throw new Error('동일한 정보의 lab_items 물품이 여러 개라 리뷰를 연결할 수 없습니다.')
  }

  const id = matches[0]?.id
  return id && isUuid(id) ? id : null
}

function formatReviewDate(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value

  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}.${month}.${day}`
}

function renderRatingStars(rating: number) {
  return `${'★'.repeat(rating)}${'☆'.repeat(5 - rating)}`
}

export default function RentalDetailPage() {
  const { itemid } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const requestVersion = useRef(0)
  const [item, setItem] = useState<RentalDetailRecord | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reviews, setReviews] = useState<ItemReview[]>([])
  const [isReviewsLoading, setIsReviewsLoading] = useState(false)
  const [reviewsError, setReviewsError] = useState<string | null>(null)
  const reviewRequestVersion = useRef(0)
  const {
    addItem,
    error: wishlistError,
    hasItem,
    setRentalPeriod,
  } = useWishlist()
  const returnPath = getListReturnPath(location.state)
  const loadReviews = useCallback(async (reviewItem: RentalDetailRecord) => {
    const currentRequest = ++reviewRequestVersion.current
    setReviews([])
    setReviewsError(null)
    setIsReviewsLoading(true)

    try {
      const { supabaseClient } = await import('../lib/supabseClient')
      const labItemId = await findLabItemId(reviewItem)
      if (!labItemId) return

      const { data: rentals, error: rentalsError } = await supabaseClient
        .from('lab_rentals')
        .select('id')
        .eq('item_id', labItemId)
      if (rentalsError) throw rentalsError

      const rentalIds = ((rentals as { id: string }[] | null) ?? [])
        .map((rental) => rental.id)
        .filter(isUuid)
      if (rentalIds.length === 0) return

      const { data, error } = await supabaseClient
        .from('lab_reviews')
        .select('rental_id, author_id, rating, body, created_at')
        .in('rental_id', rentalIds)
        .order('created_at', { ascending: false })
      if (error) throw error
      if (reviewRequestVersion.current === currentRequest) {
        setReviews((data as ItemReview[] | null) ?? [])
      }
    } catch (error) {
      if (reviewRequestVersion.current === currentRequest) {
        const message = getErrorMessage(error)
        setReviewsError(
          message
            ? `리뷰를 불러오지 못했습니다: ${message}`
            : '리뷰를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.',
        )
      }
    } finally {
      if (reviewRequestVersion.current === currentRequest) {
        setIsReviewsLoading(false)
      }
    }
  }, [])
  const loadItem = useCallback(async () => {
    const currentRequest = ++requestVersion.current
    reviewRequestVersion.current += 1
    setReviews([])
    setReviewsError(null)
    setIsReviewsLoading(false)
    if (!itemid) {
      if (requestVersion.current === currentRequest) {
        setItem(null)
        setIsLoading(false)
      }
      return
    }

    setItem(null)
    setIsLoading(true)
    setLoadError(null)
    try {
      const { supabaseClient } = await import('../lib/supabseClient')
      const { data, error } = await supabaseClient
        .from('rental_items')
        .select('*')
        .eq('item_id', itemid)
        .maybeSingle()

      if (error) throw error
      if (requestVersion.current === currentRequest) {
        setItem(data ? mapRentalItemRow(data as RentalItemRow) : null)
      }
    } catch (error) {
      if (requestVersion.current === currentRequest) {
        setItem(null)
        const message = getErrorMessage(error)
        setLoadError(
          message
            ? `물품 정보를 불러오지 못했습니다: ${message}`
            : '물품 정보를 불러오지 못했습니다. 다시 시도해 주세요.',
        )
      }
    } finally {
      if (requestVersion.current === currentRequest) setIsLoading(false)
    }
  }, [itemid])

  useEffect(() => {
    let isCurrent = true
    void Promise.resolve().then(() => {
      if (isCurrent) void loadItem()
    })
    return () => {
      isCurrent = false
      requestVersion.current += 1
    }
  }, [loadItem])

  useEffect(() => {
    let isCurrent = true
    if (item) {
      void Promise.resolve().then(() => {
        if (isCurrent) void loadReviews(item)
      })
    }
    return () => {
      isCurrent = false
      reviewRequestVersion.current += 1
    }
  }, [item, loadReviews])

  const handleRentalPeriodChange = useCallback(
    (period: RentalPeriod | null) => {
      if (item) setRentalPeriod(item.itemid, period)
    },
    [item, setRentalPeriod],
  )

  const handleReturnToList = () => navigate(returnPath)

  return (
    <>
      <Header />
      <main className="product-detail-page">
        {isLoading ? (
          <div className="product-detail-inner detail-loading" role="status">
            <span className="detail-loading-spinner" aria-hidden="true" />
            <p>물품 정보를 불러오는 중...</p>
          </div>
        ) : loadError ? (
          <div className="product-detail-inner product-detail-not-found">
            <p className="detail-error-code">DETAIL_LOAD_ERROR</p>
            <p className="detail-load-error" role="alert">{loadError}</p>
            <button
              className="product-detail-back"
              type="button"
              onClick={() => void loadItem()}
            >
              다시 시도
            </button>
            <button
              className="product-detail-back"
              type="button"
              onClick={handleReturnToList}
            >
              목록으로 돌아가기
            </button>
          </div>
        ) : item ? (
          <div className="product-detail-inner">
            <header className="product-detail-heading">
              <p className="product-detail-category">
                {getRentalCategoryLabel(item.category_id)}
              </p>
              <h1 className="product-detail-title">{item.item_name}</h1>
              <p className="detail-rating-summary" aria-live="polite">
                {isReviewsLoading
                  ? '리뷰를 불러오는 중...'
                  : reviewsError
                    ? '평점을 불러오지 못했습니다.'
                    : reviews.length > 0
                      ? `★ ${(reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length).toFixed(1)} (리뷰 ${reviews.length}개)`
                      : '★ 아직 등록된 리뷰가 없습니다.'}
              </p>
            </header>
            <div className="product-detail-layout">
              <ProductDetailImage item={item} />
              <div className="product-detail-sidebar">
                <ProductDetailInfo item={item} />
                <RentalCostCalculator
                  dailyPrice={item.daily_price}
                  onRentalPeriodChange={handleRentalPeriodChange}
                />
                <div className="product-detail-actions">
                  <button
                    className={`wishlist-add-button${hasItem(item.itemid) ? ' is-added' : ''}`}
                    type="button"
                    disabled={hasItem(item.itemid)}
                    onClick={() => addItem(item.itemid)}
                  >
                    {hasItem(item.itemid) ? '추가됨' : '희망 목록 추가'}
                  </button>
                  <button
                    className="product-detail-back"
                    type="button"
                    onClick={handleReturnToList}
                  >
                    목록으로 돌아가기
                  </button>
                </div>
                {wishlistError && (
                  <p className="wishlist-storage-error" role="alert">
                    {wishlistError}
                  </p>
                )}
              </div>
            </div>
            <p className="mvp-notice" role="note">
              체험용 MVP입니다. 실제 예약·결제·거래는 지원하지 않습니다.
            </p>
            <section className="item-reviews" aria-labelledby="item-reviews-title">
              <header className="item-reviews-heading">
                <h2 id="item-reviews-title">이용자 리뷰</h2>
                <span className="item-reviews-count">{reviews.length}개</span>
              </header>
              {isReviewsLoading ? (
                <p className="item-reviews-state" role="status">
                  리뷰를 불러오는 중...
                </p>
              ) : reviewsError ? (
                <p className="item-reviews-state is-error" role="alert">
                  {reviewsError}
                </p>
              ) : reviews.length === 0 ? (
                <p className="item-reviews-state">
                  아직 등록된 리뷰가 없습니다.
                </p>
              ) : (
                <>
                  <div className="item-reviews-summary">
                    <strong>
                      {(
                        reviews.reduce((sum, review) => sum + review.rating, 0) /
                        reviews.length
                      ).toFixed(1)}
                    </strong>
                    <span aria-label="평균 별점">
                      {renderRatingStars(
                        Math.round(
                          reviews.reduce(
                            (sum, review) => sum + review.rating,
                            0,
                          ) / reviews.length,
                        ),
                      )}
                    </span>
                    <p>총 리뷰 {reviews.length}개</p>
                  </div>
                  <ul className="item-review-list">
                    {reviews.map((review) => (
                      <li className="item-review-card" key={`${review.rental_id}-${review.author_id}`}>
                        <div className="item-review-meta">
                          <strong>작성자 {review.author_id.slice(0, 8)}</strong>
                          <time dateTime={review.created_at}>
                            {formatReviewDate(review.created_at)}
                          </time>
                        </div>
                        <p className="item-review-rating">
                          {renderRatingStars(review.rating)}{' '}
                          <span>{review.rating}.0</span>
                        </p>
                        <p className="item-review-body">{review.body}</p>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
          </div>
        ) : (
          <div className="product-detail-inner product-detail-not-found">
            <p className="detail-error-code">ITEM_NOT_FOUND</p>
            <h1 className="product-detail-title">물품을 찾을 수 없습니다.</h1>
            <button
              className="product-detail-back"
              type="button"
              onClick={handleReturnToList}
            >
              목록으로 돌아가기
            </button>
            <p className="mvp-notice" role="note">
              체험용 MVP입니다. 실제 예약·결제·거래는 지원하지 않습니다.
            </p>
          </div>
        )}
      </main>
      <Footer />
    </>
  )
}
