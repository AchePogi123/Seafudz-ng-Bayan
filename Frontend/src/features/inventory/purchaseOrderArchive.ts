/**
 * How long a finished purchase order stays on the Purchasing board.
 *
 * Purchasing is a working board, not a filing cabinet: what belongs on it is the order someone
 * still has to act on, plus a short tail of recently closed ones so a delivery received this
 * morning can still be checked. Everything older is history, and history belongs in Reports.
 *
 * Two rules keep that honest:
 *
 *  1. **Nothing is ever deleted.** This is a display filter and only a display filter. Every
 *     purchase order stays in `inventory_purchase_orders` forever, keeps coming down in full
 *     from `/api/inventory/state`, and stays searchable in the Reports archive. An order
 *     leaving the board is a change of shelf, not a loss.
 *
 *  2. **Only closed orders age out.** A PENDING or PARTIALLY_RECEIVED order is unfinished work —
 *     stock is owed and the Receive button lives on this board. Retiring one on its 8th day
 *     would strand the delivery with no way left to receive it, so open orders stay put however
 *     old they get. Age is measured from when an order *closed*, not when it was placed, so a
 *     long-running order still gets its full week of visibility after it finally lands.
 */

import type { PurchaseOrder } from './inventoryTypes'
import { useEffect, useState } from 'react'

/** Days a closed purchase order remains on the Purchasing board before moving to Reports. */
export const PURCHASE_BOARD_RETENTION_DAYS = 7

const DAY_MS = 86_400_000

/**
 * When the order stopped being work, or `undefined` while it is still open.
 *
 * Received and cancelled orders each carry their own closing stamp. `orderDate` is the fallback
 * for rows written before those stamps existed — it is the earliest defensible date, so a row
 * missing its stamp retires sooner rather than lingering forever.
 */
export const purchaseOrderClosedAt = (po: PurchaseOrder): string | undefined => {
  if (po.status === 'FULLY_RECEIVED') return po.receivedAt || po.orderDate || po.createdAt
  if (po.status === 'CANCELLED') return po.cancelledAt || po.orderDate || po.createdAt
  return undefined
}

/**
 * True once a closed order has outlived the board window.
 *
 * `now` is passed in rather than read here so a component can re-evaluate on a ticking clock and
 * every row in one render is judged against the same instant.
 */
export const isPurchaseOrderArchived = (po: PurchaseOrder, now: number): boolean => {
  const closedAt = purchaseOrderClosedAt(po)
  if (!closedAt) return false // still open: never leaves the board
  const closed = new Date(closedAt).getTime()
  if (Number.isNaN(closed)) return false // an unreadable date must not hide the order
  return now - closed > PURCHASE_BOARD_RETENTION_DAYS * DAY_MS
}

/** Splits orders into the ones the board shows and the ones that have moved to Reports. */
export const splitPurchaseOrdersByRetention = (purchaseOrders: PurchaseOrder[], now: number) => {
  const onBoard: PurchaseOrder[] = []
  const archived: PurchaseOrder[] = []
  for (const po of purchaseOrders) (isPurchaseOrderArchived(po, now) ? archived : onBoard).push(po)
  return { onBoard, archived }
}

/**
 * Whole days left before a closed order drops off the board, or `undefined` if it is not closed.
 * Drives the "leaves in 2 days" hint, so the move is never a surprise.
 */
export const daysLeftOnBoard = (po: PurchaseOrder, now: number): number | undefined => {
  const closedAt = purchaseOrderClosedAt(po)
  if (!closedAt) return undefined
  const closed = new Date(closedAt).getTime()
  if (Number.isNaN(closed)) return undefined
  const msLeft = closed + PURCHASE_BOARD_RETENTION_DAYS * DAY_MS - now
  return msLeft <= 0 ? 0 : Math.ceil(msLeft / DAY_MS)
}

/**
 * A clock that ticks while the tab is open, so "7 real-time days" means exactly that.
 *
 * The admin leaves this screen open for hours. Without a tick, an order that crosses the
 * boundary at 2pm would sit there until something else happened to re-render. A minute is far
 * finer than a day-scale boundary and costs one state update per minute.
 */
export const useNow = (intervalMs = 60_000): number => {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(timer)
  }, [intervalMs])
  return now
}

/** Shared matcher so the board and the Reports archive answer the same search the same way. */
export const purchaseOrderMatchesQuery = (po: PurchaseOrder, query: string): boolean => {
  const q = query.trim().toLowerCase()
  if (!q) return true
  return (
    po.poNumber.toLowerCase().includes(q) ||
    po.supplierName.toLowerCase().includes(q) ||
    po.items.some((item) => item.ingredientName.toLowerCase().includes(q))
  )
}
