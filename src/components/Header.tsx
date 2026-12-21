import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { useWishlist } from '../context/useWishlist'
import { getAuthErrorMessage } from '../utils/authErrors'
import { getListReturnPath } from '../utils/navigation'

const navigation = [
  { label: '물품 둘러보기', to: '/#items' },
  { label: '대여 목록', to: '/rentals' },
  { label: '물품 등록', to: '/register', className: 'nav-link--register' },
]

export default function Header() {
  const location = useLocation()
  const { itemIds } = useWishlist()
  const { isLoading, signOut, user } = useAuth()
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const [authActionError, setAuthActionError] = useState<string | null>(null)
  const closeMenu = () => setIsMenuOpen(false)
  const listPath = location.pathname.startsWith('/items/')
    ? getListReturnPath(location.state)
    : '/#items'

  const handleSignOut = async () => {
    setAuthActionError(null)
    try {
      await signOut()
      closeMenu()
    } catch (error) {
      setAuthActionError(getAuthErrorMessage(error))
    }
  }

  return (
    <header className="site-header">
      <div className="header-inner">
        <Link className="brand" to="/#home" aria-label="우리동네 물건 대여 홈">
          <svg
            className="brand-icon"
            viewBox="0 0 32 32"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M4.5 14.2 16 4.8l11.5 9.4v12.3a1 1 0 0 1-1 1h-21a1 1 0 0 1-1-1V14.2Z"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
            <path
              d="M12.3 27.5v-8.8h7.4v8.8"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
          </svg>
          <span className="brand-name">우리동네 물건 대여</span>
        </Link>

        <div className="mobile-actions">
          <button
            className="menu-toggle"
            type="button"
            aria-label={isMenuOpen ? '메뉴 닫기' : '메뉴 열기'}
            aria-expanded={isMenuOpen}
            aria-controls="primary-navigation"
            onClick={() => setIsMenuOpen((open) => !open)}
          >
            <span />
            <span />
            <span />
          </button>
          {!isLoading &&
            (user ? (
              <button
                className="nav-link nav-link--login mobile-login"
                onClick={handleSignOut}
                type="button"
              >
                로그아웃
              </button>
            ) : (
              <Link
                className="nav-link nav-link--login mobile-login"
                to="/auth"
                onClick={closeMenu}
              >
                로그인
              </Link>
            ))}
        </div>

        <nav
          className={`primary-navigation${isMenuOpen ? ' is-open' : ''}`}
          id="primary-navigation"
          aria-label="주 메뉴"
        >
          <Link className="nav-link" to={listPath} onClick={closeMenu}>
            목록
          </Link>
          <Link
            className="nav-link nav-link--wishlist"
            to="/wishlist"
            onClick={closeMenu}
          >
            희망 목록
            <span className="wishlist-count" aria-label={`${itemIds.length}개`}>
              {itemIds.length}
            </span>
          </Link>
          {navigation.map(({ label, to, className = '' }) => (
            <Link
              className={`nav-link ${className}`.trim()}
              to={to}
              key={label}
              onClick={closeMenu}
            >
              {label}
            </Link>
          ))}
          {user && (
            <Link
              className="nav-link"
              to="/mypage"
              onClick={closeMenu}
            >
              마이페이지
            </Link>
          )}
          {!isLoading &&
            (user ? (
              <>
                <span className="nav-auth-email" title={user.email ?? ''}>
                  {user.email}
                </span>
                <button
                  className="nav-auth-signout"
                  onClick={handleSignOut}
                  type="button"
                >
                  로그아웃
                </button>
              </>
            ) : (
              <>
                <Link
                  className="nav-link nav-link--login"
                  to="/auth"
                  onClick={closeMenu}
                >
                  로그인
                </Link>
                <Link
                  className="nav-link nav-link--register"
                  to="/auth?mode=signup"
                  onClick={closeMenu}
                >
                  회원가입
                </Link>
              </>
            ))}
        </nav>
        {authActionError && (
          <p className="header-auth-error" role="alert">
            {authActionError}
          </p>
        )}
      </div>
    </header>
  )
}
