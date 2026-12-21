import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router-dom'
import './App.css'
import Footer from './components/Footer'
import Header from './components/Header'
import Hero from './components/Hero'
import NearbyItems from './components/NearbyItems'
import NearbySearch from './components/NearbySearch'
import RentalDetailPage from './components/RentalDetailPage'
import Recommendations from './components/Recommendations'
import RegisterItemPage from './components/RegisterItemPage'
import WishlistPage from './components/WishlistPage'
import { AuthProvider } from './context/AuthProvider'
import { WishlistProvider } from './context/WishlistProvider'
import RentalsPage from './pages/RentalsPage'
import MyPage from './pages/MyPage'
import ReviewPage from './pages/ReviewPage'
import { getRentalIllustration } from './utils/rentalDetails'
import { getErrorMessage } from './utils/errorMessage'
import type { NearbyItem, RentalCategory, RentalStatus, SearchFilters } from './types/rental'
import { buildSearchUrl, filterNearbyItems, readSearchFilters } from './utils/rentalSearch'

const AuthPage = lazy(() => import('./components/AuthPage'))

type RentalItemRow = {
  item_id: string
  item_name: string
  category_id: string
  description: string
  daily_price: number
  image_url: string
}

const categoryLabels: Record<string, RentalCategory> = {
  TOOL: '공구',
  CAMPING: '캠핑',
  APPLIANCE: '가전',
  HOME: '생활용품',
  ETC: '기타',
  ELECTRONICS: '전자기기',
}

function mapRentalItem(row: RentalItemRow): NearbyItem {
  const category = categoryLabels[row.category_id] ?? '기타'
  const status: RentalStatus = '대여가능'

  return {
    itemid: row.item_id,
    category,
    neighborhood: '동네',
    distanceKm: null,
    name: row.item_name,
    description: row.description,
    dailyPrice: row.daily_price,
    status,
    illustration: getRentalIllustration(row.category_id),
    imageUrl: row.image_url,
  }
}

function HomePage() {
  const location = useLocation()
  const [initialSearchFilters] = useState(() =>
    readSearchFilters(window.location.search),
  )
  const [searchKeyword, setSearchKeyword] = useState(
    initialSearchFilters.keyword,
  )
  const [appliedSearchKeyword, setAppliedSearchKeyword] = useState(
    initialSearchFilters.appliedKeyword,
  )
  const [selectedCategory, setSelectedCategory] =
    useState<SearchFilters['category']>(initialSearchFilters.category)
  const [selectedDistance, setSelectedDistance] =
    useState<SearchFilters['distance']>(initialSearchFilters.distance)
  const [rentalItems, setRentalItems] = useState<NearbyItem[]>([])
  const [isItemsLoading, setIsItemsLoading] = useState(true)
  const [itemsError, setItemsError] = useState<string | null>(null)

  const filteredNearbyItems = filterNearbyItems(
    rentalItems,
    appliedSearchKeyword,
    selectedCategory,
    selectedDistance,
  )

  const loadRentalItems = useCallback(async (isRetry = false) => {
    if (isRetry) {
      setIsItemsLoading(true)
      setItemsError(null)
    }
    try {
      const { supabaseClient } = await import('./lib/supabseClient')
      const { data, error } = await supabaseClient
        .from('rental_items')
        .select('*')
        .order('created_at', { ascending: false })

      if (error) throw error
      setRentalItems((data as RentalItemRow[]).map(mapRentalItem))
    } catch (error) {
      const message = getErrorMessage(error)
      setItemsError(
        message
          ? `물품 목록을 불러오지 못했습니다: ${message}`
          : '물품 목록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.',
      )
    } finally {
      setIsItemsLoading(false)
    }
  }, [])

  useEffect(() => {
    void Promise.resolve().then(() => loadRentalItems())
  }, [loadRentalItems])

  const resetSearch = () => {
    setSearchKeyword('')
    setAppliedSearchKeyword('')
    setSelectedCategory('전체')
    setSelectedDistance('all')
  }

  useEffect(() => {
    const nextUrl = buildSearchUrl(window.location.href, {
      keyword: searchKeyword,
      appliedKeyword: appliedSearchKeyword,
      category: selectedCategory,
      distance: selectedDistance,
    })

    window.history.replaceState(window.history.state, '', nextUrl)
  }, [searchKeyword, appliedSearchKeyword, selectedCategory, selectedDistance])

  useEffect(() => {
    const sectionId = decodeURIComponent(location.hash.slice(1))
    if (!sectionId) return

    requestAnimationFrame(() => {
      document.getElementById(sectionId)?.scrollIntoView()
    })
  }, [location.hash])

  return (
    <>
      <Header />
      <main>
        <Hero />
        <Recommendations />
        <NearbySearch
          keyword={searchKeyword}
          category={selectedCategory}
          distance={selectedDistance}
          onKeywordChange={setSearchKeyword}
          onSearch={() => setAppliedSearchKeyword(searchKeyword.trim())}
          onCategoryChange={setSelectedCategory}
          onDistanceChange={setSelectedDistance}
          onReset={resetSearch}
        />
        <NearbyItems
          items={filteredNearbyItems}
          hasItems={rentalItems.length > 0}
          isLoading={isItemsLoading}
          error={itemsError}
          onRetry={() => void loadRentalItems(true)}
        />
      </main>
      <Footer />
    </>
  )
}

function NotFoundPage() {
  return (
    <>
      <Header />
      <main className="product-detail-page">
        <div className="product-detail-inner product-detail-not-found">
          <h1 className="product-detail-title">페이지를 찾을 수 없습니다.</h1>
          <Link className="product-detail-back" to="/">
            홈으로 돌아가기
          </Link>
        </div>
      </main>
      <Footer />
    </>
  )
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <WishlistProvider>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/items/:itemid" element={<RentalDetailPage />} />
            <Route path="/wishlist" element={<WishlistPage />} />
            <Route path="/rentals" element={<RentalsPage />} />
            <Route path="/mypage" element={<MyPage />} />
            <Route
              path="/rentals/:rentalId/review"
              element={<ReviewPage />}
            />
            <Route path="/register" element={<RegisterItemPage />} />
            <Route
              path="/auth"
              element={
                <Suspense
                  fallback={
                    <main className="auth-page" role="status">
                      인증 화면을 불러오는 중...
                    </main>
                  }
                >
                  <AuthPage />
                </Suspense>
              }
            />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </WishlistProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App
