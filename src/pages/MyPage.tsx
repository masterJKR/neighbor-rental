import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import Footer from '../components/Footer'
import Header from '../components/Header'
import ProductIllustration from '../components/ProductIllustration'
import { useAuth } from '../context/useAuth'
import { getErrorMessage } from '../utils/errorMessage'
import { formatWon, getRentalIllustration } from '../utils/rentalDetails'

type OwnedItem = {
  id: string
  item_name: string
  category: string
  daily_price: number
  image_url: string | null
}

type JoinedItem = {
  item_name: string
  image_url?: string | null
  category?: string
} | {
  item_name: string
  image_url?: string | null
  category?: string
}[] | null

type RentalRecord = {
  id: string
  item_id: string
  renter_id: string
  start_date: string
  end_date: string
  total_price: number | string
  status: string
  created_at: string
  lab_items: JoinedItem
}

type ReceivedReview = {
  rental_id: string
  author_id: string
  rating: number
  body: string
  created_at: string
}

type MyPageData = {
  items: OwnedItem[]
  ownerRentals: RentalRecord[]
  renterRentals: RentalRecord[]
  receivedReviews: ReceivedReview[]
  reviewedRentalIds: string[]
}

const emptyData: MyPageData = {
  items: [],
  ownerRentals: [],
  renterRentals: [],
  receivedReviews: [],
  reviewedRentalIds: [],
}

function getJoinedItem(joined: JoinedItem) {
  return Array.isArray(joined) ? joined[0] ?? null : joined
}

function formatDate(value: string) {
  return value ? value.replaceAll('-', '.') : '날짜 정보 없음'
}

function formatTimestamp(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return formatDate(value)
  return new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium' }).format(date)
}

function getStatusLabel(status: string) {
  switch (status) {
    case 'APPROVED':
      return '수락됨 · APPROVED'
    case 'RENTING':
    case 'ACTIVE':
      return `대여 중 · ${status}`
    case 'RETURNED':
      return '반납 완료 · RETURNED'
    default:
      return status
  }
}

function summarizeReviews(reviews: ReceivedReview[]) {
  if (reviews.length === 0) return null
  const average =
    reviews.reduce((total, review) => total + review.rating, 0) / reviews.length
  return { average, count: reviews.length }
}

function ItemImage({
  imageUrl,
  name,
  category,
}: {
  imageUrl: string | null | undefined
  name: string
  category: string
}) {
  const [imageFailed, setImageFailed] = useState(false)
  if (!imageUrl || imageFailed) {
    return (
      <div className="mypage-item-image">
        <ProductIllustration illustration={getRentalIllustration(category)} />
      </div>
    )
  }
  return (
    <div className="mypage-item-image">
      <img src={imageUrl} alt={name} onError={() => setImageFailed(true)} />
    </div>
  )
}

function RentalCard({
  rental,
  ownerView = false,
  reviewed,
}: {
  rental: RentalRecord
  ownerView?: boolean
  reviewed?: boolean
}) {
  const item = getJoinedItem(rental.lab_items)
  return (
    <li className="mypage-rental-card">
      <div className="mypage-rental-heading">
        <h3>{item?.item_name ?? '물품 정보 없음'}</h3>
        <span className="rental-status-badge">{getStatusLabel(rental.status)}</span>
      </div>
      <dl className="mypage-rental-details">
        {ownerView && (
          <div>
            <dt>대여자</dt>
            <dd>이용자 {rental.renter_id.slice(0, 8)}</dd>
          </div>
        )}
        <div>
          <dt>대여 기간</dt>
          <dd>
            {formatDate(rental.start_date)} ~ {formatDate(rental.end_date)}
          </dd>
        </div>
        <div>
          <dt>총 요금</dt>
          <dd>{formatWon(Number(rental.total_price))}</dd>
        </div>
      </dl>
      {ownerView && rental.status === 'RETURNED' && (
        <div className="mypage-rental-actions">
          {reviewed ? (
            <span className="mypage-reviewed-badge">리뷰 작성 완료</span>
          ) : (
            <Link
              className="rental-review-link"
              to={`/rentals/${rental.id}/review?role=owner`}
            >
              대여자 리뷰 남기기
            </Link>
          )}
        </div>
      )}
    </li>
  )
}

export default function MyPage() {
  const { isLoading: isAuthLoading, user } = useAuth()
  const location = useLocation()
  const [data, setData] = useState<MyPageData>(emptyData)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [retryCount, setRetryCount] = useState(0)
  const [selectedTab, setSelectedTab] = useState<'items' | 'provider' | 'renter'>(
    'items',
  )
  const userId = user?.id
  const notice =
    typeof location.state === 'object' &&
    location.state !== null &&
    'notice' in location.state &&
    typeof location.state.notice === 'string'
      ? location.state.notice
      : null

  useEffect(() => {
    let isCurrent = true
    if (isAuthLoading) {
      return () => {
        isCurrent = false
      }
    }
    if (!userId) {
      return () => {
        isCurrent = false
      }
    }

    const loadData = async () => {
      setIsLoading(true)
      setLoadError(null)
      try {
        const { supabaseClient } = await import('../lib/supabseClient')
        const [itemsResult, renterRentalsResult, reviewsResult] =
          await Promise.all([
            supabaseClient
              .from('lab_items')
              .select('id, item_name, category, daily_price, image_url')
              .eq('owner_id', userId)
              .order('created_at', { ascending: false }),
            supabaseClient
              .from('lab_rentals')
              .select(
                'id, item_id, renter_id, start_date, end_date, total_price, status, created_at, lab_items(item_name, image_url, category)',
              )
              .eq('renter_id', userId)
              .order('created_at', { ascending: false }),
            supabaseClient
              .from('lab_reviews')
              .select('rental_id, author_id, rating, body, created_at')
              .eq('target_id', userId)
              .order('created_at', { ascending: false }),
          ])

        if (itemsResult.error) throw itemsResult.error
        if (renterRentalsResult.error) throw renterRentalsResult.error
        if (reviewsResult.error) throw reviewsResult.error

        const items = (itemsResult.data ?? []) as OwnedItem[]
        const renterRentals =
          (renterRentalsResult.data ?? []) as RentalRecord[]
        const receivedReviews =
          (reviewsResult.data ?? []) as ReceivedReview[]
        let ownerRentals: RentalRecord[] = []
        let reviewedRentalIds: string[] = []

        if (items.length > 0) {
          const itemIds = items.map((item) => item.id)
          const ownerRentalsResult = await supabaseClient
            .from('lab_rentals')
            .select(
              'id, item_id, renter_id, start_date, end_date, total_price, status, created_at, lab_items(item_name)',
            )
            .in('item_id', itemIds)
            .order('created_at', { ascending: false })
          if (ownerRentalsResult.error) throw ownerRentalsResult.error
          ownerRentals = (ownerRentalsResult.data ?? []) as RentalRecord[]

          const rentalIds = ownerRentals.map((rental) => rental.id)
          if (rentalIds.length > 0) {
            const reviewedResult = await supabaseClient
              .from('lab_reviews')
              .select('rental_id')
              .eq('author_id', userId)
              .in('rental_id', rentalIds)
            if (reviewedResult.error) throw reviewedResult.error
            reviewedRentalIds = (reviewedResult.data ?? []).map(
              (review: { rental_id: string }) => review.rental_id,
            )
          }
        }

        if (isCurrent) {
          setData({
            items,
            ownerRentals,
            renterRentals,
            receivedReviews,
            reviewedRentalIds,
          })
        }
      } catch (error) {
        if (isCurrent) {
          const message = getErrorMessage(error)
          setLoadError(
            message
              ? `마이페이지 정보를 불러오지 못했습니다: ${message}`
              : '마이페이지 정보를 불러오지 못했습니다. 다시 시도해 주세요.',
          )
        }
      } finally {
        if (isCurrent) setIsLoading(false)
      }
    }

    void Promise.resolve().then(() => {
      if (isCurrent) void loadData()
    })
    return () => {
      isCurrent = false
    }
  }, [isAuthLoading, retryCount, userId])

  const reviewSummary = summarizeReviews(data.receivedReviews)

  return (
    <>
      <Header />
      <main className="mypage-page">
        <div className="mypage-inner">
          <header className="mypage-heading">
            <p className="section-eyebrow">MY PAGE</p>
            <h1 className="product-detail-title">마이페이지</h1>
            <p>등록한 물품과 대여 내역, 받은 리뷰를 한곳에서 확인하세요.</p>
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
              <p>마이페이지는 로그인 후 이용할 수 있습니다.</p>
              <Link className="rentals-login-link" to="/auth">
                로그인하기
              </Link>
            </section>
          ) : (
            <>
              <section className="mypage-profile-card" aria-label="내 프로필">
                <div>
                  <p className="mypage-profile-label">로그인 계정</p>
                  <h2>{user.email ?? '이메일 정보 없음'}</h2>
                </div>
                <div className="mypage-rating-summary">
                  <span className="mypage-rating-star" aria-hidden="true">
                    ★
                  </span>
                  <div>
                    <strong>
                      {reviewSummary
                        ? reviewSummary.average.toFixed(1)
                        : '평점 없음'}
                    </strong>
                    <span>받은 리뷰 {reviewSummary?.count ?? 0}개</span>
                  </div>
                </div>
              </section>

              {isLoading ? (
                <p className="wishlist-empty" role="status">
                  마이페이지 정보를 불러오는 중...
                </p>
              ) : loadError ? (
                <section className="rentals-empty" role="alert">
                  <p>{loadError}</p>
                  <button
                    className="product-detail-back"
                    type="button"
                    onClick={() => setRetryCount((count) => count + 1)}
                  >
                    다시 시도
                  </button>
                </section>
              ) : (
                <>
                  <div className="mypage-tabs" role="tablist" aria-label="마이페이지 메뉴">
                    <button
                      id="mypage-tab-items"
                      type="button"
                      role="tab"
                      aria-selected={selectedTab === 'items'}
                      aria-controls="mypage-panel-items"
                      onClick={() => setSelectedTab('items')}
                    >
                      내 등록 물품
                    </button>
                    <button
                      id="mypage-tab-provider"
                      type="button"
                      role="tab"
                      aria-selected={selectedTab === 'provider'}
                      aria-controls="mypage-panel-provider"
                      onClick={() => setSelectedTab('provider')}
                    >
                      내 물건 대여 현황
                    </button>
                    <button
                      id="mypage-tab-renter"
                      type="button"
                      role="tab"
                      aria-selected={selectedTab === 'renter'}
                      aria-controls="mypage-panel-renter"
                      onClick={() => setSelectedTab('renter')}
                    >
                      내 대여 및 리뷰
                    </button>
                  </div>

                  {selectedTab === 'items' && (
                    <section
                      className="mypage-tab-panel"
                      id="mypage-panel-items"
                      role="tabpanel"
                      aria-labelledby="mypage-tab-items"
                    >
                      <div className="mypage-section-heading">
                        <div>
                          <h2>내 등록 물품</h2>
                          <p>등록 물품별로 받은 별점과 리뷰를 확인할 수 있습니다.</p>
                        </div>
                        <Link className="rentals-login-link" to="/register">
                          물품 등록하기
                        </Link>
                      </div>
                      {data.items.length === 0 ? (
                        <div className="rentals-empty">
                          <h2>등록한 물품이 없습니다.</h2>
                          <p>물품을 등록하면 이곳에서 리뷰와 함께 확인할 수 있습니다.</p>
                        </div>
                      ) : (
                        <ul className="mypage-item-list">
                          {data.items.map((item) => {
                            const itemRentalIds = new Set(
                              data.ownerRentals
                                .filter((rental) => rental.item_id === item.id)
                                .map((rental) => rental.id),
                            )
                            const itemReviews = data.receivedReviews.filter(
                              (review) => itemRentalIds.has(review.rental_id),
                            )
                            const rating =
                              itemReviews.length > 0
                                ? itemReviews.reduce(
                                    (total, review) => total + review.rating,
                                    0,
                                  ) / itemReviews.length
                                : null
                            return (
                              <li key={item.id}>
                                <Link
                                  className="mypage-item-card"
                                  to={`/items/${item.id}`}
                                >
                                  <ItemImage
                                    imageUrl={item.image_url}
                                    name={item.item_name}
                                    category={item.category}
                                  />
                                  <div className="mypage-item-content">
                                    <div className="mypage-item-title">
                                      <h3>{item.item_name}</h3>
                                      <span>{item.category}</span>
                                    </div>
                                    <p className="mypage-item-price">
                                      {formatWon(item.daily_price)} / 일
                                    </p>
                                    <p className="mypage-item-rating">
                                      {rating === null
                                        ? '아직 리뷰가 없습니다'
                                        : `★ ${rating.toFixed(1)} · 리뷰 ${itemReviews.length}개`}
                                    </p>
                                  </div>
                                </Link>
                              </li>
                            )
                          })}
                        </ul>
                      )}
                    </section>
                  )}

                  {selectedTab === 'provider' && (
                    <section
                      className="mypage-tab-panel"
                      id="mypage-panel-provider"
                      role="tabpanel"
                      aria-labelledby="mypage-tab-provider"
                    >
                      <div className="mypage-section-heading">
                        <div>
                          <h2>내 물건 대여 현황</h2>
                          <p>내 물품을 이용한 대여자와 리뷰 작성 상태입니다.</p>
                        </div>
                      </div>
                      {data.ownerRentals.length === 0 ? (
                        <div className="rentals-empty">
                          <h2>아직 대여 내역이 없습니다.</h2>
                          <p>내 물품의 대여 내역이 생기면 이곳에 표시됩니다.</p>
                        </div>
                      ) : (
                        <ul className="mypage-rental-list">
                          {data.ownerRentals.map((rental) => (
                            <RentalCard
                              key={rental.id}
                              rental={rental}
                              ownerView
                              reviewed={data.reviewedRentalIds.includes(rental.id)}
                            />
                          ))}
                        </ul>
                      )}
                    </section>
                  )}

                  {selectedTab === 'renter' && (
                    <section
                      className="mypage-tab-panel"
                      id="mypage-panel-renter"
                      role="tabpanel"
                      aria-labelledby="mypage-tab-renter"
                    >
                      <div className="mypage-section-heading">
                        <div>
                          <h2>내 대여 목록</h2>
                          <p>신청한 대여 내역과 현재 상태입니다.</p>
                        </div>
                      </div>
                      {data.renterRentals.length === 0 ? (
                        <div className="rentals-empty">
                          <h2>아직 대여 내역이 없습니다.</h2>
                          <p>희망 목록에서 대여를 신청하면 이곳에서 확인할 수 있습니다.</p>
                          <Link className="rentals-login-link" to="/wishlist">
                            희망 목록 보기
                          </Link>
                        </div>
                      ) : (
                        <ul className="mypage-rental-list">
                          {data.renterRentals.map((rental) => (
                            <RentalCard key={rental.id} rental={rental} />
                          ))}
                        </ul>
                      )}

                      <div className="mypage-received-reviews">
                        <div className="mypage-section-heading">
                          <div>
                            <h2>내가 받은 리뷰</h2>
                            <p>공급자가 남긴 별점과 리뷰 내용입니다.</p>
                          </div>
                        </div>
                        {data.receivedReviews.length === 0 ? (
                          <p className="mypage-empty-inline">아직 받은 리뷰가 없습니다.</p>
                        ) : (
                          <ul className="mypage-review-list">
                            {data.receivedReviews.map((review) => (
                              <li
                                className="mypage-review-card"
                                key={`${review.rental_id}-${review.author_id}`}
                              >
                                <div className="mypage-review-heading">
                                  <strong>★ {review.rating}.0</strong>
                                  <span>
                                    작성자 {review.author_id.slice(0, 8)}
                                  </span>
                                  <time dateTime={review.created_at}>
                                    {formatTimestamp(review.created_at)}
                                  </time>
                                </div>
                                <p>{review.body}</p>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </section>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </main>
      <Footer />
    </>
  )
}
