import React, { useState, useMemo } from 'react'
import type { Ingredient, PurchaseOrder, StockTransaction, InventoryItemType } from './inventoryTypes'
import type { ToastMessage } from './InventoryToast'
import {
  buildReportCsv,
  downloadCsv,
  printReportArea,
  reportFilename,
  type ReportSheet,
} from './reportExport'
import {
  Button,
  Card,
  CardHeader,
  EmptyState,
  Segmented,
  StockStatusBadge,
  TypeBadge,
  Select,
  formatDate,
  formatQty,
} from './ui'

const Metric: React.FC<{ label: string; value: string; note?: string; tone?: 'danger' }> = ({ label, value, note, tone }) => (
  <div className="inv-stat">
    <span className="inv-stat-label">{label}</span>
    <span className="inv-stat-value" style={tone === 'danger' ? { color: 'var(--inv-danger)' } : undefined}>
      {value}
    </span>
    {note && <span className="inv-stat-note">{note}</span>}
  </div>
)

const HORIZON_LABEL = { TODAY: 'today', WEEK: 'the last 7 days', MONTH: 'the last 30 days', YEAR: 'this year' } as const

const REPORT_LABEL = {
  CONSUMPTION: 'Usage',
  PURCHASING: 'Purchasing',
  WASTE: 'Waste',
  REORDER: 'Reorder list',
} as const

const TYPE_FILTER_LABEL = { ALL: 'All items', FOOD: 'Food', PACKAGING: 'Packaging' } as const

interface InventoryReportsTabProps {
  ingredients: Ingredient[]
  purchaseOrders: PurchaseOrder[]
  transactions: StockTransaction[]
  onNotify: (toast: Omit<ToastMessage, 'id'>) => void
}

export const InventoryReportsTab: React.FC<InventoryReportsTabProps> = ({
  ingredients,
  purchaseOrders,
  transactions,
  onNotify,
}) => {
  const [activeReportSubTab, setActiveReportSubTab] = useState<
    'CONSUMPTION' | 'PURCHASING' | 'WASTE' | 'REORDER'
  >('CONSUMPTION')

  const [dateHorizon, setDateHorizon] = useState<'TODAY' | 'WEEK' | 'MONTH' | 'YEAR'>('MONTH')
  const [reportTypeFilter, setReportTypeFilter] = useState<'ALL' | InventoryItemType>('ALL')

  const foodItems = useMemo(
    () => ingredients.filter((i) => (i.itemType || 'FOOD') === 'FOOD'),
    [ingredients]
  )
  const packagingItems = useMemo(
    () => ingredients.filter((i) => i.itemType === 'PACKAGING'),
    [ingredients]
  )

  const reportStart = useMemo(() => {
    const now = new Date()
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    if (dateHorizon === 'WEEK') start.setDate(start.getDate() - 6)
    if (dateHorizon === 'MONTH') start.setDate(start.getDate() - 29)
    if (dateHorizon === 'YEAR') {
      start.setMonth(0, 1)
    }
    return start
  }, [dateHorizon])

  const consumptionTransactions = useMemo(
    () =>
      transactions.filter((transaction) => {
        const isConsumption = transaction.type === 'CONSUMPTION'
        const isInRange =
          new Date(transaction.timestamp).getTime() >= reportStart.getTime() &&
          new Date(transaction.timestamp).getTime() <= new Date().getTime()
        const matchesClassification =
          reportTypeFilter === 'ALL' ||
          (transaction.itemType || 'FOOD') === reportTypeFilter
        return isConsumption && isInRange && matchesClassification
      }),
    [transactions, reportStart, reportTypeFilter]
  )

  const consumptionBuckets = useMemo(() => {
    const addHours = (date: Date, hours: number) => new Date(date.getTime() + hours * 3600000)
    const addDays = (date: Date, days: number) => new Date(date.getTime() + days * 86400000)
    const formatDay = (date: Date) =>
      date.toLocaleDateString('en-PH', { month: 'short', day: 'numeric' })
    const buckets: { label: string; start: Date; end: Date }[] = []

    if (dateHorizon === 'TODAY') {
      for (let hour = 0; hour < 24; hour += 4) {
        const start = new Date(reportStart)
        start.setHours(hour)
        const end = addHours(start, 4)
        buckets.push({
          label: start.toLocaleTimeString('en-PH', { hour: 'numeric', hour12: true }),
          start,
          end,
        })
      }
    } else if (dateHorizon === 'WEEK') {
      for (let day = 0; day < 7; day += 1) {
        const start = addDays(reportStart, day)
        buckets.push({
          label: start.toLocaleDateString('en-PH', { weekday: 'short' }),
          start,
          end: addDays(start, 1),
        })
      }
    } else if (dateHorizon === 'MONTH') {
      for (let period = 0; period < 6; period += 1) {
        const start = addDays(reportStart, period * 5)
        const end = addDays(start, 5)
        buckets.push({
          label: `${formatDay(start)}–${formatDay(addDays(end, -1))}`,
          start,
          end,
        })
      }
    } else {
      const year = reportStart.getFullYear()
      for (let month = 0; month < 12; month += 1) {
        buckets.push({
          label: new Date(year, month, 1).toLocaleDateString('en-PH', { month: 'short' }),
          start: new Date(year, month, 1),
          end: new Date(year, month + 1, 1),
        })
      }
    }

    return buckets.map((bucket) => ({
      ...bucket,
      count: consumptionTransactions.filter((transaction) => {
        const timestamp = new Date(transaction.timestamp).getTime()
        return timestamp >= bucket.start.getTime() && timestamp < bucket.end.getTime()
      }).length,
    }))
  }, [dateHorizon, reportStart, consumptionTransactions])

  const consumedRanking = useMemo(() => {
    const totals = new Map<
      string,
      {
        id: string
        name: string
        itemType: InventoryItemType
        unit: string
        quantity: number
        movementCount: number
      }
    >()

    consumptionTransactions.forEach((transaction) => {
      const current = totals.get(transaction.ingredientId) || {
        id: transaction.ingredientId,
        name: transaction.ingredientName,
        itemType: transaction.itemType || 'FOOD',
        unit: transaction.unit,
        quantity: 0,
        movementCount: 0,
      }
      current.quantity += Math.abs(transaction.quantityDelta)
      current.movementCount += 1
      totals.set(transaction.ingredientId, current)
    })

    // Stock given back by cancelled orders is not real usage
    transactions.forEach((transaction) => {
      if (transaction.type !== 'ORDER_RETURN') return
      if (new Date(transaction.timestamp).getTime() < reportStart.getTime()) return
      if (reportTypeFilter !== 'ALL' && (transaction.itemType || 'FOOD') !== reportTypeFilter) return
      const current = totals.get(transaction.ingredientId)
      if (current) current.quantity = Math.max(0, current.quantity - Math.abs(transaction.quantityDelta))
    })

    return Array.from(totals.values()).sort((a, b) => b.movementCount - a.movementCount)
  }, [consumptionTransactions, transactions, reportStart, reportTypeFilter])

  // The card shows the leaders; the export carries the whole ranking.
  const topConsumedItems = useMemo(() => consumedRanking.slice(0, 4), [consumedRanking])

  // Waste transactions
  const wasteTxs = useMemo(() => {
    return transactions.filter((t) => {
      const matchesType = t.type === 'WASTE'
      const isInRange = new Date(t.timestamp).getTime() >= reportStart.getTime()
      const matchesClassification =
        reportTypeFilter === 'ALL' || (t.itemType || 'FOOD') === reportTypeFilter
      return matchesType && isInRange && matchesClassification
    })
  }, [transactions, reportStart, reportTypeFilter])

  // Waste is counted, not valued: the stockroom holds no unit prices to price it with, and the
  // items in a single group are measured in different units, so a summed quantity would be
  // meaningless. What is honest and useful is how often it happened and to how many items.
  const wasteItemsAffected = useMemo(
    () => new Set(wasteTxs.map((t) => t.ingredientId)).size,
    [wasteTxs]
  )

  const wasteBreakdown = useMemo(() => {
    const totals = new Map<
      string,
      { reason: string; itemType: InventoryItemType; count: number; items: Set<string> }
    >()
    wasteTxs.forEach((transaction) => {
      const reason = transaction.reason?.trim() || 'No reason specified'
      const itemType = transaction.itemType || 'FOOD'
      const key = `${itemType}:${reason}`
      const current = totals.get(key) || { reason, itemType, count: 0, items: new Set<string>() }
      current.count += 1
      current.items.add(transaction.ingredientId)
      totals.set(key, current)
    })
    return Array.from(totals.values()).sort((a, b) => b.count - a.count)
  }, [wasteTxs])

  const activePOs = useMemo(() => {
    return purchaseOrders.filter((po) => po.status !== 'CANCELLED')
  }, [purchaseOrders])

  const purchaseOrdersInPeriod = useMemo(
    () =>
      activePOs.filter((po) => new Date(po.orderDate).getTime() >= reportStart.getTime()),
    [activePOs, reportStart]
  )

  const pendingOrdersCount = purchaseOrders.filter((po) => po.status === 'PENDING').length
  const receivedOrdersCount = purchaseOrdersInPeriod.filter((po) => po.status === 'FULLY_RECEIVED').length
  const orderedLineCount = useMemo(
    () => purchaseOrdersInPeriod.reduce((sum, po) => sum + po.items.length, 0),
    [purchaseOrdersInPeriod]
  )

  const reorderItems = ingredients
    .filter((i) => i.currentStock <= i.minStockLevel)
    .filter((i) => reportTypeFilter === 'ALL' || (i.itemType || 'FOOD') === reportTypeFilter)
    .sort((a, b) => a.currentStock / Math.max(a.minStockLevel, 1) - b.currentStock / Math.max(b.minStockLevel, 1))

  const maxBucket = Math.max(...consumptionBuckets.map((b) => b.count), 1)
  const period = HORIZON_LABEL[dateHorizon]
  const reportLabel = REPORT_LABEL[activeReportSubTab]

  /**
   * The rows for whichever sub-report is on screen, with the same filters applied.
   *
   * Exporting what is displayed — rather than a fixed "everything" dump — is what makes the file
   * answerable: the period and item-type filters ride along in the metadata, so the numbers in
   * the file can be reconciled with the screen they came from.
   */
  const activeSheet = useMemo((): ReportSheet => {
    if (activeReportSubTab === 'CONSUMPTION') {
      return {
        title: `Inventory usage — ${period}`,
        columns: ['Item', 'Type', 'Usage entries', 'Quantity used', 'Unit'],
        rows: consumedRanking.map((item) => [
          item.name,
          item.itemType,
          item.movementCount,
          formatQty(item.quantity),
          item.unit,
        ]),
      }
    }

    if (activeReportSubTab === 'PURCHASING') {
      return {
        title: `Purchasing — ${period}`,
        columns: ['PO number', 'Supplier', 'Order date', 'Status', 'Lines', 'Item', 'Ordered', 'Received', 'Unit'],
        rows: purchaseOrdersInPeriod.flatMap((po) =>
          po.items.map((line) => [
            po.poNumber,
            po.supplierName,
            formatDate(po.orderDate),
            po.status.replace(/_/g, ' '),
            po.items.length,
            line.ingredientName,
            formatQty(line.orderedQuantity),
            formatQty(line.receivedQuantity),
            line.unit,
          ])
        ),
      }
    }

    if (activeReportSubTab === 'WASTE') {
      return {
        title: `Waste and shrinkage — ${period}`,
        // Row-level, not the grouped view: a reason with a date and an item against it is what
        // someone checking the stockroom can actually follow up on.
        columns: ['Date', 'Item', 'Type', 'Quantity', 'Unit', 'Reason', 'Recorded by', 'Reference'],
        rows: wasteTxs.map((tx) => [
          formatDate(tx.timestamp, true),
          tx.ingredientName,
          tx.itemType || 'FOOD',
          formatQty(Math.abs(tx.quantityDelta)),
          tx.unit,
          tx.reason?.trim() || 'No reason specified',
          tx.performedBy,
          tx.referenceNo,
        ]),
      }
    }

    return {
      title: 'Reorder list',
      columns: ['Item', 'Type', 'Category', 'On hand', 'Minimum', 'Suggested order', 'Unit', 'Status', 'Supplier'],
      rows: reorderItems.map((item) => [
        item.name,
        item.itemType || 'FOOD',
        item.category,
        formatQty(item.currentStock),
        formatQty(item.minStockLevel),
        formatQty(item.preferredRestockQty),
        item.baseUnit,
        item.status.replace(/_/g, ' '),
        item.supplierName || '',
      ]),
    }
  }, [activeReportSubTab, period, consumedRanking, purchaseOrdersInPeriod, wasteTxs, reorderItems])

  /** Period and filters travel with the file, so a saved export stays interpretable. */
  const exportMeta = {
    Report: reportLabel,
    Period: activeReportSubTab === 'REORDER' ? 'Current stock levels' : `Covers ${period}`,
    'Item type': TYPE_FILTER_LABEL[reportTypeFilter],
    Location: 'Caloocan Flagship Hub',
    Generated: formatDate(new Date().toISOString(), true),
  }

  const handleExportCsv = () => {
    if (activeSheet.rows.length === 0) {
      onNotify({
        type: 'info',
        title: 'Nothing to export',
        description: `The ${reportLabel.toLowerCase()} report has no rows for ${
          activeReportSubTab === 'REORDER' ? 'the current filters' : period
        }.`,
      })
      return
    }
    const filename = reportFilename(reportLabel)
    downloadCsv(filename, buildReportCsv(activeSheet, exportMeta))
    onNotify({
      type: 'success',
      title: 'Spreadsheet downloaded',
      description: `${filename} — ${activeSheet.rows.length} ${
        activeSheet.rows.length === 1 ? 'row' : 'rows'
      }. Opens in Excel or Google Sheets.`,
    })
  }

  const handlePrint = () => {
    if (activeSheet.rows.length === 0) {
      onNotify({
        type: 'info',
        title: 'Nothing to print',
        description: `The ${reportLabel.toLowerCase()} report has no rows for ${
          activeReportSubTab === 'REORDER' ? 'the current filters' : period
        }.`,
      })
      return
    }
    printReportArea()
  }

  return (
    <div className="space-y-5">
      <div className="inv-section-header">
        <div className="min-w-0">
          <h2 className="inv-section-title">Reports</h2>
          <p className="inv-section-desc">Usage, purchasing, waste and reordering for {period}.</p>
        </div>
        <div className="inv-section-actions">
          <Button variant="secondary" icon="download" onClick={handleExportCsv}>
            Export CSV
          </Button>
          <Button variant="secondary" icon="print" onClick={handlePrint}>
            Print / Save PDF
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Segmented
          label="Report"
          value={activeReportSubTab}
          onChange={setActiveReportSubTab}
          options={[
            { value: 'CONSUMPTION', label: 'Usage' },
            { value: 'PURCHASING', label: 'Purchasing' },
            { value: 'WASTE', label: 'Waste' },
            { value: 'REORDER', label: 'Reorder list' },
          ]}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            size="sm"
            label="Item type"
            value={reportTypeFilter}
            onChange={setReportTypeFilter}
            options={[
              { value: 'ALL', label: 'All items' },
              { value: 'FOOD', label: 'Food' },
              { value: 'PACKAGING', label: 'Packaging' },
            ]}
          />
          {activeReportSubTab !== 'REORDER' && (
            <Select<typeof dateHorizon>
              ariaLabel="Period"
              size="sm"
              className="w-auto"
              value={dateHorizon}
              onChange={setDateHorizon}
              options={[
                { value: 'TODAY', label: 'Today' },
                { value: 'WEEK', label: 'Last 7 days' },
                { value: 'MONTH', label: 'Last 30 days' },
                { value: 'YEAR', label: 'This year' },
              ]}
            />
          )}
        </div>
      </div>

      {/* Everything inside this wrapper is what Print / Save PDF puts on paper; the toolbar and
          filters above it are deliberately left out. See `body.inv-printing` in the stylesheet. */}
      <div id="inv-print-area" className="space-y-5">
        <div className="inv-print-head" aria-hidden="true">
          <h1>Seafudz ng Bayan — {activeSheet.title}</h1>
          <p>
            {TYPE_FILTER_LABEL[reportTypeFilter]} · Caloocan Flagship Hub · Generated{' '}
            {formatDate(new Date().toISOString(), true)}
          </p>
        </div>

      {activeReportSubTab === 'CONSUMPTION' && (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
          <Card className="xl:col-span-2">
            <CardHeader
              title="Usage movements"
              description={`Recorded usage entries over ${period}`}
              actions={
                <span className="text-sm text-[var(--inv-text-3)]">
                  <b className="font-semibold text-[var(--inv-text)]">{consumptionTransactions.length}</b> total
                </span>
              }
            />
            <div className="inv-card-body">
              {consumptionTransactions.length === 0 ? (
                <EmptyState
                  compact
                  icon="history"
                  title="No usage recorded in this period"
                  description="Usage appears here when stock is recorded as kitchen usage."
                />
              ) : (
                <div className="flex h-56 items-end gap-2 sm:gap-4" role="list" aria-label="Usage movements by period">
                  {consumptionBuckets.map((bucket) => (
                    <div
                      key={bucket.label}
                      role="listitem"
                      className="group flex h-full flex-1 flex-col items-center justify-end gap-2"
                      aria-label={`${bucket.label}: ${bucket.count} movements`}
                    >
                      <span className="text-xs font-medium text-[var(--inv-text-2)]">{bucket.count || ''}</span>
                      <div
                        className="w-full max-w-10 rounded-t-md bg-[var(--inv-brand)] opacity-85 transition-opacity group-hover:opacity-100"
                        style={{ height: `${bucket.count === 0 ? 2 : Math.max(6, (bucket.count / maxBucket) * 170)}px` }}
                      />
                      <span className="text-center text-[11px] leading-tight text-[var(--inv-text-3)]">{bucket.label}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="Most used items" description="By number of usage entries" />
            {topConsumedItems.length === 0 ? (
              <EmptyState compact icon="box" title="Nothing to rank yet" />
            ) : (
              <table className="inv-table">
                <thead>
                  <tr>
                    <th scope="col">Item</th>
                    <th scope="col" className="is-num">Entries</th>
                    <th scope="col" className="is-num">Quantity</th>
                  </tr>
                </thead>
                <tbody>
                  {topConsumedItems.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <div className="inv-cell-primary">{item.name}</div>
                        <div className="inv-cell-secondary">
                          <TypeBadge itemType={item.itemType} />
                        </div>
                      </td>
                      <td className="is-num">{item.movementCount}</td>
                      <td className="is-num font-semibold text-[var(--inv-text)]">
                        {formatQty(item.quantity)} {item.unit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </div>
      )}

      {activeReportSubTab === 'PURCHASING' && (
        <div className="space-y-5">
          <div className="inv-stats">
            <Metric label="Orders placed" value={String(purchaseOrdersInPeriod.length)} note="Excludes cancelled orders" />
            <Metric label="Received" value={String(receivedOrdersCount)} note="Fully delivered" />
            <Metric label="Pending orders" value={String(pendingOrdersCount)} note="Awaiting delivery" />
            <Metric label="Lines ordered" value={String(orderedLineCount)} note="Items across all orders" />
          </div>
        </div>
      )}

      {activeReportSubTab === 'WASTE' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Metric
              label={
                reportTypeFilter === 'PACKAGING'
                  ? 'Packaging write-offs'
                  : reportTypeFilter === 'FOOD'
                  ? 'Food write-offs'
                  : 'Waste and shrinkage entries'
              }
              value={String(wasteTxs.length)}
              note="Entries recorded in this period"
              tone={wasteTxs.length > 0 ? 'danger' : undefined}
            />
            <Metric
              label="Items affected"
              value={String(wasteItemsAffected)}
              note="Distinct stockroom items written off"
            />
          </div>
          <Card>
            <CardHeader title="Waste by reason" description="Reasons recorded with waste entries" />
            {wasteBreakdown.length === 0 ? (
              <EmptyState compact icon="checkCircle" title="No waste recorded in this period" />
            ) : (
              <div className="inv-table-wrap">
                <table className="inv-table">
                  <thead>
                    <tr>
                      <th scope="col">Reason</th>
                      <th scope="col">Type</th>
                      <th scope="col" className="is-num">Entries</th>
                      <th scope="col" className="is-num">Items</th>
                    </tr>
                  </thead>
                  <tbody>
                    {wasteBreakdown.map((item) => (
                      <tr key={`${item.itemType}:${item.reason}`}>
                        <td className="max-w-[360px] text-[var(--inv-text)]">{item.reason}</td>
                        <td>
                          <TypeBadge itemType={item.itemType} />
                        </td>
                        <td className="is-num">{item.count}</td>
                        <td className="is-num font-semibold text-[var(--inv-text)]">{item.items.size}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {activeReportSubTab === 'REORDER' && (
        <div className="space-y-5">
          <div className="inv-stats">
            <Metric label="To reorder" value={String(reorderItems.length)} note="At or below minimum" />
            <Metric label="Items tracked" value={String(ingredients.length)} note="Caloocan Flagship Hub" />
            <Metric label="Food" value={String(foodItems.length)} note="Stockroom items" />
            <Metric label="Packaging" value={String(packagingItems.length)} note="Stockroom items" />
          </div>
          <Card>
            <CardHeader title="Reorder list" description="Lowest relative to minimum first" />
            {reorderItems.length === 0 ? (
              <EmptyState compact icon="checkCircle" title="Nothing needs reordering" description="All items are above their minimum levels." />
            ) : (
              <div className="inv-table-wrap max-h-[480px] overflow-y-auto">
                <table className="inv-table">
                  <thead>
                    <tr>
                      <th scope="col">Item</th>
                      <th scope="col" className="is-num">On hand</th>
                      <th scope="col" className="is-num hidden sm:table-cell">Minimum</th>
                      <th scope="col" className="is-num hidden md:table-cell">Suggested order</th>
                      <th scope="col">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reorderItems.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <div className="inv-cell-primary">{item.name}</div>
                          <div className="inv-cell-secondary">
                            <TypeBadge itemType={item.itemType} />
                          </div>
                        </td>
                        <td className="is-num font-semibold text-[var(--inv-text)]">
                          {formatQty(item.currentStock)} {item.baseUnit}
                        </td>
                        <td className="is-num hidden sm:table-cell">
                          {formatQty(item.minStockLevel)} {item.baseUnit}
                        </td>
                        <td className="is-num hidden md:table-cell">
                          {formatQty(item.preferredRestockQty)} {item.baseUnit}
                        </td>
                        <td>
                          <StockStatusBadge status={item.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}
      </div>
    </div>
  )
}

export default InventoryReportsTab
