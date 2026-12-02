import { useEffect, useState } from 'react'
import { API_BASE_URL } from './api'

/**
 * A dish the kitchen actually sells, with the order history that earned it its place.
 *
 * `orderCount` is the number of separate orders the dish appeared in — the storefront's
 * definition of a bestseller. `rank` is its standing across the whole food menu, not just
 * across the handful returned here.
 */
export interface BestsellerDish {
  id: string
  name: string
  description: string
  price: number
  category: string
  image: string
  isAvailable: boolean
  rank: number
  orderCount: number
  unitsSold: number
  lastOrderedAt: string | null
}

interface BestsellersState {
  bestsellers: BestsellerDish[]
  /** False while the first request is still out, so callers can hold their curated shelf. */
  isLoaded: boolean
}

/**
 * Asks the server which dishes guests order most often.
 *
 * Drinks and add-ons are filtered out server-side, so whatever comes back is already shelf-ready.
 * A failure resolves to an empty list rather than throwing: the landing page is the first thing a
 * visitor sees, and it falls back to its curated line-up instead of showing an error.
 */
export function useBestsellers(limit = 6): BestsellersState {
  const [state, setState] = useState<BestsellersState>({ bestsellers: [], isLoaded: false })

  useEffect(() => {
    let cancelled = false

    const load = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/menu/bestsellers?limit=${encodeURIComponent(limit)}`)
        if (!response.ok) throw new Error(`Bestseller request failed (${response.status}).`)
        const payload = await response.json()
        const dishes: BestsellerDish[] = Array.isArray(payload?.data) ? payload.data : []
        if (!cancelled) setState({ bestsellers: dishes, isLoaded: true })
      } catch (error) {
        console.warn('Could not load bestselling dishes:', error)
        if (!cancelled) setState({ bestsellers: [], isLoaded: true })
      }
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [limit])

  return state
}
