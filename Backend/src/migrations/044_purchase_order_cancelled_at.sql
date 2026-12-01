-- Purchase order cancellation timestamp
--
-- The Purchasing board keeps a closed order on screen for 7 days after it closes, then lets it
-- fall through to the Reports archive. A received order has `received_at` to date that window
-- from. A cancelled one had no closing stamp at all, so the only date available was `order_date`
-- -- which retires an order cancelled *today* the instant its order date is more than a week
-- old. `cancelled_at` is the matching closing stamp, so both kinds of closed order get the same
-- full 7 days on the board.
--
-- Nothing is deleted here or anywhere else in this feature: the board filters what it shows,
-- while every purchase order stays in this table and stays searchable in Reports.

ALTER TABLE inventory_purchase_orders ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;

-- Orders cancelled before this column existed carry no true cancellation time. Their order date
-- is the only stamp on record, so it stands in. It is never later than the real cancellation, so
-- backfilling it can only retire an old order sooner, never strand one on the board.
UPDATE inventory_purchase_orders
   SET cancelled_at = COALESCE(order_date, created_at)
 WHERE status = 'CANCELLED'
   AND cancelled_at IS NULL;
