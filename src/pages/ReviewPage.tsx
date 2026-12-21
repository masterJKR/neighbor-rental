import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import Footer from '../components/Footer'
import Header from '../components/Header'
import ProductIllustration from '../components/ProductIllustration'
import { useAuth } from '../context/useAuth'
import { getErrorMessage } from '../utils/errorMessage'
import { formatRentalDate, getRentalIllustration } from '../utils/rentalDetails'
import { isUuid } from '../utils/uuid'

type ReviewRentalRecord = {
  id: string
  item_id?: string | null
  renter_id: string
  start_date: string
  end_date: string
  status: string
  returned_at: string | null
  lab_items: {
    item_name: string
    image_url: string | null
    category: string
    owner_id: string | null
  }[] | {
    item_name: string
    image_url: string | null
    category: string
    owner_id: string | null
  } | null
}

function isDuplicateReviewError(error: unknown) {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === '23505'
  )
}

function isCheckConstraintError(error: unknown) {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === '23514'
  )
}

function getNavigationNotice(state: unknown) {
  if (typeof state !== 'object' || state === null || !('notice' in state)) {
    return null
  }
  return typeof state.notice === 'string' ? state.notice : null
}

function formatReturnedAt(value: string | null) {
  if (!value) return '반납 일시 정보 없음'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value

  return new Intl.DateTimeFormat('ko-KR', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

function getRentalItem(rental: ReviewRentalRecord) {
  return Array.isArray(rental.lab_items)
    ? rental.lab_items[0] ?? null
    : rental.lab_items
}

function ReviewItemImage({ rental }: { rental: ReviewRentalRecord }) {
  const item = getRentalItem(rental)
  if (!item?.image_url) {
    return (
      <div className="review-summary-image">
        <ProductIllustration
          illustration={getRentalIllustration(item?.category ?? '')}
        />
      </div>
    )
  }

  return (
    <div className="review-summary-image">
      <img src={item.image_url} alt={item.item_name} />
    </div>
  )
}

export default function ReviewPage() {
  const { rentalId } = useParams()
  const { isLoading: isAuthLoading, user } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [rental, setRental] = useState<ReviewRentalRecord | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [retryCount, setRetryCount] = useState(0)
  const [rating, setRating] = useState(0)
  const [reviewText, setReviewText] = useState('')
  const [ratingError, setRatingError] = useState<string | null>(null)
  const [reviewTextError, setReviewTextError] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const userId = user?.id
  const notice = getNavigationNotice(location.state)

  useEffect(() => {
    let isCurrent = true
    if (isAuthLoading) {
      return () => {
        isCurrent = false
      }
    }

    if (!userId || !rentalId) {
      return () => {
        isCurrent = false
      }
    }

    const loadRental = async () => {
      setIsLoading(true)
      setLoadError(null)
      try {
        const { supabaseClient } = await import('../lib/supabseClient')
        const { data, error } = await supabaseClient
          .from('lab_rentals')
          .select(
            'id, item_id, renter_id, start_date, end_date, status, returned_at, lab_items(id, owner_id, item_name, image_url, category)',
          )
          .eq('id', rentalId)
          .maybeSingle()

        if (error) throw error
        if (!data) {
          throw new Error('대여 내역을 찾을 수 없습니다.')
        }
        const rentalRecord = data as ReviewRentalRecord
        const ownerId = getRentalItem(rentalRecord)?.owner_id
        if (rentalRecord.renter_id !== userId && ownerId !== userId) {
          throw new Error('이 대여 내역에 접근할 권한이 없습니다.')
        }
        if (isCurrent) setRental(rentalRecord)
      } catch (error) {
        if (isCurrent) {
          const message = getErrorMessage(error)
          setLoadError(
            message
              ? `대여 정보를 불러오지 못했습니다: ${message}`
              : '대여 정보를 불러오지 못했습니다. 다시 시도해 주세요.',
          )
        }
      } finally {
        if (isCurrent) setIsLoading(false)
      }
    }

    void loadRental()
    return () => {
      isCurrent = false
    }
  }, [isAuthLoading, rentalId, retryCount, userId])

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSubmitting || !user || !rental) return

    const nextRatingError =
      rating >= 1 && rating <= 5 ? null : '별점을 선택해 주세요.'
    const trimmedReview = reviewText.trim()
    const nextReviewTextError =
      trimmedReview.length < 5
        ? '리뷰를 5자 이상 입력해 주세요.'
        : trimmedReview.length > 500
          ? '리뷰는 500자 이하로 입력해 주세요.'
          : null
    setRatingError(nextRatingError)
    setReviewTextError(nextReviewTextError)
    setSubmitError(null)
    if (nextRatingError || nextReviewTextError) return

    setIsSubmitting(true)
    try {
      const { supabaseClient } = await import('../lib/supabseClient')
      const item = getRentalItem(rental)
      const ownerId = item?.owner_id ?? null
      const isRenterReviewer = user.id === rental.renter_id
      const isOwnerReviewer = user.id === ownerId
      if (!isRenterReviewer && !isOwnerReviewer) {
        setSubmitError('이 대여 건의 리뷰를 작성할 권한이 없습니다.')
        return
      }

      let targetId = isOwnerReviewer ? rental.renter_id : ownerId
      if (!targetId) {
        if (!rental.item_id || !isUuid(rental.item_id)) {
          setSubmitError(
            '대여 물품 ID가 없거나 올바른 UUID가 아니어서 소유자 정보를 조회할 수 없습니다.',
          )
          return
        }

        const { data: labItem, error: itemError } = await supabaseClient
          .from('lab_items')
          .select('owner_id')
          .eq('id', rental.item_id)
          .single()

        if (itemError) {
          setSubmitError(
            `물품 소유자 정보를 확인하지 못해 리뷰를 저장하지 않았습니다: ${itemError.message}`,
          )
          return
        }
        targetId = labItem?.owner_id ?? null
      }

      const userId = user.id
      const missingFields: string[] = []
      if (!rentalId || !rental.id) missingFields.push('rental_id')
      if (!userId) missingFields.push('author_id')
      if (!targetId) missingFields.push('target_id')
      if (!rentalId || !rental.id || !userId || !targetId) {
        setSubmitError(
          `필수 UUID가 없어 리뷰를 저장하지 않았습니다: ${missingFields.join(', ')}.`,
        )
        return
      }
      if (rentalId !== rental.id) {
        setSubmitError('URL의 대여 ID와 조회된 대여 ID가 일치하지 않습니다.')
        return
      }

      const invalidFields: string[] = []
      if (!isUuid(rental.id)) invalidFields.push('rental_id')
      if (!isUuid(userId)) invalidFields.push('author_id')
      if (!isUuid(targetId)) invalidFields.push('target_id')
      if (invalidFields.length > 0) {
        setSubmitError(
          `올바르지 않은 UUID 값이 있어 리뷰를 저장하지 않았습니다: ${invalidFields.join(', ')}.`,
        )
        return
      }

      if (userId === targetId) {
        setSubmitError('본인에게는 리뷰를 작성할 수 없습니다.')
        return
      }

      const { error } = await supabaseClient.from('lab_reviews').insert({
        rental_id: rental.id,
        author_id: userId,
        target_id: targetId,
        rating,
        body: trimmedReview,
      })

      if (error) {
        if (isCheckConstraintError(error)) {
          setSubmitError('본인에게는 리뷰를 작성할 수 없습니다.')
          return
        }
        throw error
      }
      navigate('/mypage', {
        state: { notice: '리뷰가 등록되었습니다.' },
      })
    } catch (error) {
      if (isDuplicateReviewError(error)) {
        setSubmitError('이미 이 대여 건에 대한 리뷰를 작성했습니다.')
        return
      }
      const message = getErrorMessage(error)
      setSubmitError(
        message
          ? `리뷰를 저장하지 못했습니다: ${message}. lab_reviews 테이블과 RLS 설정을 확인해 주세요.`
          : '리뷰를 저장하지 못했습니다. 다시 시도해 주세요.',
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  const item = rental ? getRentalItem(rental) : null

  return (
    <>
      <Header />
      <main className="rentals-page">
        <div className="review-page-inner">
          <header className="register-heading">
            <p className="section-eyebrow">RENTAL REVIEW</p>
            <h1 className="product-detail-title">
              {rental && user?.id === getRentalItem(rental)?.owner_id
                ? '대여자 리뷰 작성'
                : '물품 이용 리뷰 작성'}
            </h1>
            <p>
              {rental && user?.id === getRentalItem(rental)?.owner_id
                ? '대여자의 이용 경험을 이웃과 나눠 주세요.'
                : '대여한 물품에 대한 경험을 이웃과 나눠 주세요.'}
            </p>
          </header>

          {notice && (
            <p className="rental-list-notice" role="status">
              {notice}
            </p>
          )}

          {isAuthLoading ? (
            <p className="wishlist-empty" role="status">
              로그인 정보를 확인하는 중...
            </p>
          ) : !user ? (
            <section className="rentals-empty">
              <h2>로그인이 필요합니다</h2>
              <p>대여 리뷰는 로그인 후 작성할 수 있습니다.</p>
              <Link className="rentals-login-link" to="/auth">
                로그인하기
              </Link>
            </section>
          ) : !rentalId ? (
            <section className="rentals-empty" role="alert">
              <p>대여 내역 정보를 확인할 수 없습니다.</p>
              <Link className="rentals-login-link" to="/rentals">
                대여 목록으로
              </Link>
            </section>
          ) : isLoading ? (
            <p className="wishlist-empty" role="status">
              대여 정보를 불러오는 중...
            </p>
          ) : loadError ? (
            <div className="rentals-empty" role="alert">
              <p>{loadError}</p>
              <button
                className="product-detail-back"
                type="button"
                onClick={() => setRetryCount((count) => count + 1)}
              >
                다시 시도
              </button>
            </div>
          ) : rental ? (
            <>
              <section className="review-rental-summary">
                <ReviewItemImage rental={rental} />
                <div>
                  <p className="section-eyebrow">
                    {user.id === item?.owner_id ? '대여자 리뷰' : '물품 이용 리뷰'}
                  </p>
                  <h2>{item?.item_name ?? '물품 정보 없음'}</h2>
                  <dl className="rental-history-details">
                    <div>
                      <dt>대여 기간</dt>
                      <dd>
                        {formatRentalDate(rental.start_date)} ~{' '}
                        {formatRentalDate(rental.end_date)}
                      </dd>
                    </div>
                    <div>
                      <dt>반납 일시</dt>
                      <dd>{formatReturnedAt(rental.returned_at)}</dd>
                    </div>
                  </dl>
                </div>
              </section>

              {rental.status !== 'RETURNED' ? (
                <section className="rentals-empty" role="alert">
                  <h2>반납 완료된 대여만 리뷰를 작성할 수 있습니다.</h2>
                  <Link className="rentals-login-link" to="/rentals">
                    대여 목록으로
                  </Link>
                </section>
              ) : (
                <form
                  className="register-form-card review-form-card"
                  onSubmit={handleSubmit}
                  noValidate
                >
                  <div className="register-field">
                    <span className="register-label">별점</span>
                    <div
                      className="review-rating"
                      role="group"
                      aria-label="별점 선택"
                    >
                      {[1, 2, 3, 4, 5].map((value) => (
                        <button
                          className={`review-rating-button${value <= rating ? ' is-selected' : ''}`}
                          type="button"
                          key={value}
                          aria-label={`${value}점`}
                          aria-pressed={rating === value}
                          onClick={() => {
                            setRating(value)
                            setRatingError(null)
                          }}
                        >
                          ★
                        </button>
                      ))}
                    </div>
                    {ratingError && (
                      <p className="register-field-error" role="alert">
                        {ratingError}
                      </p>
                    )}
                  </div>

                  <div className="register-field">
                    <label className="register-label" htmlFor="review-text">
                      리뷰 내용
                    </label>
                    <textarea
                      className="register-input register-textarea"
                      id="review-text"
                      value={reviewText}
                      maxLength={500}
                      aria-invalid={Boolean(reviewTextError)}
                      aria-describedby={
                        reviewTextError ? 'review-text-error' : 'review-text-count'
                      }
                      onChange={(event) => {
                        setReviewText(event.target.value)
                        setReviewTextError(null)
                      }}
                    />
                    <div className="review-text-meta">
                      {reviewTextError && (
                        <p
                          className="register-field-error"
                          id="review-text-error"
                          role="alert"
                        >
                          {reviewTextError}
                        </p>
                      )}
                      <p id="review-text-count">{reviewText.length}/500자</p>
                    </div>
                  </div>

                  {submitError && (
                    <p className="register-form-message is-error" role="alert">
                      {submitError}
                    </p>
                  )}

                  <div className="register-actions">
                    <Link className="register-cancel-button" to="/rentals">
                      나중에 작성하기
                    </Link>
                    <button
                      className="register-primary-button"
                      type="submit"
                      disabled={isSubmitting}
                    >
                      {isSubmitting ? '등록 중...' : '리뷰 등록하기'}
                    </button>
                  </div>
                </form>
              )}
            </>
          ) : null}
        </div>
      </main>
      <Footer />
    </>
  )
}
