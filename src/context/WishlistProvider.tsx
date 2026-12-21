import {
  useCallback,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import type { RentalPeriod } from '../types/rental'
import { WishlistContext, type WishlistState } from './wishlistContext'

const WISHLIST_KEY = 'gakkai_wishlist'

function readWishlist(): Omit<WishlistState, 'rentalPeriods'> {
  try {
    const storedValue = window.localStorage.getItem(WISHLIST_KEY)
    if (storedValue === null) return { itemIds: [], error: null }

    const parsed: unknown = JSON.parse(storedValue)
    if (
      !Array.isArray(parsed) ||
      !parsed.every((itemId): itemId is string => typeof itemId === 'string')
    ) {
      return {
        itemIds: [],
        error: '저장된 희망 목록 형식이 올바르지 않습니다.',
      }
    }

    return {
      itemIds: [...new Set(parsed)],
      error: null,
    }
  } catch (error) {
    if (error instanceof SyntaxError) {
      return {
        itemIds: [],
        error: '저장된 희망 목록을 읽을 수 없습니다.',
      }
    }
    if (error instanceof DOMException) {
      return {
        itemIds: [],
        error: '브라우저 저장소에 접근할 수 없습니다.',
      }
    }
    throw error
  }
}

export function WishlistProvider({ children }: { children: ReactNode }) {
  const [wishlist, setWishlist] = useState<
    Omit<WishlistState, 'rentalPeriods'>
  >(readWishlist)
  const [rentalPeriods, setRentalPeriods] = useState<
    Record<string, RentalPeriod>
  >({})

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key === WISHLIST_KEY || event.key === null) {
        setWishlist(readWishlist())
      }
    }

    window.addEventListener('storage', handleStorage)
    return () => window.removeEventListener('storage', handleStorage)
  }, [])

  const addItem = useCallback(
    (itemId: string) => {
      if (!itemId.trim()) {
        setWishlist((current) => ({
          ...current,
          error: '유효하지 않은 물품은 희망 목록에 추가할 수 없습니다.',
        }))
        return false
      }

      if (wishlist.itemIds.includes(itemId)) return true

      const itemIds = [...wishlist.itemIds, itemId]
      try {
        window.localStorage.setItem(WISHLIST_KEY, JSON.stringify(itemIds))
        setWishlist({ itemIds, error: null })
        return true
      } catch (error) {
        if (error instanceof DOMException) {
          setWishlist((current) => ({
            ...current,
            error: '희망 목록을 저장할 수 없습니다. 브라우저 저장소를 확인해 주세요.',
          }))
          return false
        }
        throw error
      }
    },
    [wishlist.itemIds],
  )

  const removeItem = useCallback(
    (itemId: string) => {
      if (!wishlist.itemIds.includes(itemId)) return true

      const itemIds = wishlist.itemIds.filter((savedId) => savedId !== itemId)
      try {
        window.localStorage.setItem(WISHLIST_KEY, JSON.stringify(itemIds))
        setWishlist({ itemIds, error: null })
        return true
      } catch (error) {
        if (error instanceof DOMException) {
          setWishlist((current) => ({
            ...current,
            error: '희망 목록을 변경할 수 없습니다. 브라우저 저장소를 확인해 주세요.',
          }))
          return false
        }
        throw error
      }
    },
    [wishlist.itemIds],
  )

  const hasItem = useCallback(
    (itemId: string) => wishlist.itemIds.includes(itemId),
    [wishlist.itemIds],
  )

  const setRentalPeriod = useCallback(
    (itemid: string, period: RentalPeriod | null) => {
      setRentalPeriods((current) => {
        if (period === null) {
          if (!current[itemid]) return current
          const next = { ...current }
          delete next[itemid]
          return next
        }

        return { ...current, [itemid]: period }
      })
    },
    [],
  )

  return (
    <WishlistContext.Provider
      value={{ ...wishlist, rentalPeriods, addItem, hasItem, removeItem, setRentalPeriod }}
    >
      {children}
    </WishlistContext.Provider>
  )
}
