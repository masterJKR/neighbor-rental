import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { getErrorMessage } from '../utils/errorMessage'
import { formatWon, getRentalIllustration } from '../utils/rentalDetails'
import Footer from '../components/Footer'
import Header from '../components/Header'
import ProductIllustration from '../components/ProductIllustration'

type RentalRecord = {
  id: string
  item_id: string
  start_date: string
  end_date: string
  daily_price: number
  total_price: number | string
  status: string
  approved_at: string | null
  returned_at: string | null
  created_at: string
  lab_items: {
    item_name: string
    image_url: string | null
    category: string
  }[] | {
    item_name: string
    image_url: string | null
    category: string
  } | null
}

function getNavigationNotice(state: unknown) {
  if (typeof state !== 'object' || state === null || !('notice' in state)) {
    return null
  }
  return typeof state.notice === 'string' ? state.notice : null
}

function formatApprovedAt(value: string | null) {
  if (!value) return '수락 일시 정보 없음'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value

  return new Intl.DateTimeFormat('ko-KR', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

function formatRentalTimestamp(value: string | null) {
  if (!value) return '반납 일시 정보 없음'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value

  return new Intl.DateTimeFormat('ko-KR', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

const returnableStatuses = ['APPROVED', 'RENTING', 'ACTIVE']

function RentalItemImage({ rental }: { rental: RentalRecord }) {
  const [imageFailed, setImageFailed] = useState(false)
  const item = Array.isArray(rental.lab_items)
    ? rental.lab_items[0]
    : rental.lab_items

  if (!item?.image_url || imageFailed) {
    return (
      <div className="rental-history-image">
        <ProductIllustration
          illustration={getRentalIllustration(item?.category ?? '')}
        />
      </div>
    )
  }

  return (
    <div className="rental-history-image">
      <img
        src={item.image_url}
        alt={item.item_name}
        onError={() => setImageFailed(true)}
      />
    </div>
  )
}

export default function RentalsPage() {
  const { isLoading: isAuthLoading, user } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [rentals, setRentals] = useState<RentalRecord[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [retryCount, setRetryCount] = useState(0)
  const [returningRentalId, setReturningRentalId] = useState<string | null>(
    null,
  )
  const [returnError, setReturnError] = useState<string | null>(null)
  const notice = getNavigationNotice(location.state)
  const userId = user?.id

  const handleReturn = async (rental: RentalRecord) => {
    if (!user || returningRentalId) return
    if (!window.confirm('이 물품을 반납 처리할까요?')) return

    setReturningRentalId(rental.id)
    setReturnError(null)
    try {
      const { supabaseClient } = await import('../lib/supabseClient')
      const returnedAt = new Date().toISOString()
      const { data, error } = await supabaseClient
        .from('lab_rentals')
        .update({ status: 'RETURNED', returned_at: returnedAt })
        .eq('id', rental.id)
        .eq('renter_id', user.id)
        .in('status', returnableStatuses)
        .select('id')
        .maybeSingle()

      if (error) throw error
      if (!data) {
        throw new Error('대여 내역이 없거나 이미 반납 처리되었습니다.')
      }

      let notice: string | undefined
      const { error: daysError } = await supabaseClient
        .from('lab_days')
        .delete()
        .eq('rental_id', rental.id)
      if (daysError) {
        notice =
          '반납은 완료했지만 예약 날짜 정리에 실패했습니다. 관리자에게 문의해 주세요.'
      }

      navigate(`/rentals/${rental.id}/review`, {
        state: { notice },
      })
    } catch (error) {
      const message = getErrorMessage(error)
      setReturnError(
        message
          ? `반납 처리에 실패했습니다: ${message}`
          : '반납 처리에 실패했습니다. 다시 시도해 주세요.',
      )
    } finally {
      setReturningRentalId(null)
    }
  }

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

    const loadRentals = async () => {
      setIsLoading(true)
      setLoadError(null)
      try {
        const { supabaseClient } = await import('../lib/supabseClient')
        const { data, error } = await supabaseClient
          .from('lab_rentals')
          .select(
            'id, item_id, start_date, end_date, daily_price, total_price, status, approved_at, returned_at, created_at, lab_items(item_name, image_url, category)',
          )
          .eq('renter_id', userId)
          .order('created_at', { ascending: false })

        if (error) throw error
        if (isCurrent) setRentals((data as RentalRecord[] | null) ?? [])
      } catch (error) {
        if (isCurrent) {
          const message = getErrorMessage(error)
          setLoadError(
            message
              ? `대여 내역을 불러오지 못했습니다: ${message}`
              : '대여 내역을 불러오지 못했습니다. 다시 시도해 주세요.',
          )
        }
      } finally {
        if (isCurrent) setIsLoading(false)
      }
    }

    void loadRentals()
    return () => {
      isCurrent = false
    }
  }, [isAuthLoading, retryCount, userId])

  return (
    <>
      <Header />
      <main className="rentals-page">
        <div className="rentals-page-inner">
          <header className="rentals-page-heading">
            <p className="section-eyebrow">MY RENTALS</p>
            <h1 className="product-detail-title">대여 목록</h1>
            <p>신청한 대여 내역과 일정을 확인할 수 있습니다.</p>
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
              <p>대여 내역은 로그인 후 확인할 수 있습니다.</p>
              <Link className="rentals-login-link" to="/auth">
                로그인하기
              </Link>
            </section>
          ) : isLoading ? (
            <p className="wishlist-empty" role="status">
              대여 내역을 불러오는 중...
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
          ) : rentals.length === 0 ? (
            <div className="rentals-empty">
              <h2>아직 대여 내역이 없습니다.</h2>
              <p>희망 목록에서 대여 신청을 완료하면 이곳에서 확인할 수 있습니다.</p>
              <Link className="rentals-login-link" to="/wishlist">
                희망 목록 보기
              </Link>
            </div>
          ) : (
            <ul className="rental-history-list">
              {rentals.map((rental) => (
                <li className="rental-history-card" key={rental.id}>
                  <RentalItemImage rental={rental} />
                  <div className="rental-history-content">
                    <div className="rental-history-title-row">
                      <h2>
                        {(Array.isArray(rental.lab_items)
                          ? rental.lab_items[0]?.item_name
                          : rental.lab_items?.item_name) ?? '물품 정보 없음'}
                      </h2>
                      <span className="rental-status-badge">
                        {rental.status === 'RETURNED'
                          ? '반납 완료 · RETURNED'
                          : rental.status === 'APPROVED'
                            ? '수락됨 · APPROVED'
                            : rental.status}
                      </span>
                    </div>
                    <dl className="rental-history-details">
                      <div>
                        <dt>대여 기간</dt>
                        <dd>
                          {rental.start_date} ~ {rental.end_date}
                        </dd>
                      </div>
                      <div>
                        <dt>1일 요금</dt>
                        <dd>{formatWon(rental.daily_price)}</dd>
                      </div>
                      <div>
                        <dt>총 요금</dt>
                        <dd>{formatWon(Number(rental.total_price))}</dd>
                      </div>
                      <div>
                        <dt>수락 일시</dt>
                        <dd>{formatApprovedAt(rental.approved_at)}</dd>
                      </div>
                      {rental.status === 'RETURNED' && (
                        <div>
                          <dt>반납 일시</dt>
                          <dd>{formatRentalTimestamp(rental.returned_at)}</dd>
                        </div>
                      )}
                    </dl>
                    {returnError && (
                      <p className="rental-return-error" role="alert">
                        {returnError}
                      </p>
                    )}
                    <div className="rental-history-actions">
                      {rental.status === 'RETURNED' ? (
                        <Link
                          className="rental-review-link"
                          to={`/rentals/${rental.id}/review`}
                        >
                          리뷰 작성하기
                        </Link>
                      ) : returnableStatuses.includes(rental.status) ? (
                        <button
                          className="rental-return-button"
                          type="button"
                          disabled={returningRentalId !== null}
                          onClick={() => void handleReturn(rental)}
                        >
                          {returningRentalId === rental.id
                            ? '반납 처리 중...'
                            : '반납하기'}
                        </button>
                      ) : null}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </main>
      <Footer />
    </>
  )
}
