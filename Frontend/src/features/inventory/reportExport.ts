/**
 * Export helpers for the inventory reports.
 *
 * Both run entirely in the browser: the Reports tab already holds every figure it shows, so
 * there is nothing a server round trip would add. That keeps the export in step with the
 * filters on screen (item type, period, sub-report) instead of re-deriving them in SQL.
 *
 * The spreadsheet is CSV rather than real .xlsx. CSV opens natively in Excel, Google Sheets and
 * LibreOffice, and it needs no dependency; a true .xlsx would mean shipping a workbook writer to
 * the browser or adding a backend route. `transactionExportService.js` is not reusable here —
 * it is built around orders and sales totals, not stock items.
 */

/** A sheet to export: a title, a header row, and the body rows. */
export interface ReportSheet {
  title: string
  columns: string[]
  rows: (string | number)[][]
}

/** Quotes a single CSV field. Always quoted, so commas, quotes and newlines are all safe. */
const csvField = (value: string | number): string => `"${String(value ?? '').replace(/"/g, '""')}"`

const csvRow = (cells: (string | number)[]): string => cells.map(csvField).join(',')

/**
 * Builds the CSV text for a report.
 *
 * `meta` lines go above the table so the file says what it is and when it was taken — a bare
 * grid of numbers with no period on it is the thing that makes an export untrustworthy later.
 */
export function buildReportCsv(sheet: ReportSheet, meta: Record<string, string> = {}): string {
  const lines: string[] = [csvRow([sheet.title])]
  for (const [key, value] of Object.entries(meta)) lines.push(csvRow([key, value]))
  lines.push('')
  lines.push(csvRow(sheet.columns))
  for (const row of sheet.rows) lines.push(csvRow(row))
  return lines.join('\r\n')
}

/** `Inventory-Usage-2026-11-28.csv` — sortable, and says what it holds. */
export function reportFilename(reportLabel: string, extension = 'csv'): string {
  const stamp = new Date()
  const date = [
    stamp.getFullYear(),
    String(stamp.getMonth() + 1).padStart(2, '0'),
    String(stamp.getDate()).padStart(2, '0'),
  ].join('-')
  const slug = reportLabel.replace(/[^a-z0-9]+/gi, '-').replace(/(^-|-$)/g, '')
  return `Inventory-${slug}-${date}.${extension}`
}

/**
 * Hands the file to the browser. Mirrors AdminExportTransactionsModal: blob, object URL,
 * synthetic click, then revoke so the blob is not held for the life of the tab.
 *
 * The leading U+FEFF is a UTF-8 byte-order mark. Without it Excel on Windows reads the file as
 * the system codepage and mangles "₱", "ñ" and the en dashes in the period labels.
 */
export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  // Safari needs the URL to outlive the click, so revoke on the next turn rather than inline.
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

/**
 * Prints the report through the browser's own print dialog, which is also where "Save as PDF"
 * lives on every current browser — so this covers the PDF ask without a PDF writer.
 *
 * `body.inv-printing` is the switch for every print rule in admin-inventory.css. Scoping the
 * rules to a class that exists only while this function runs is deliberate: that stylesheet is
 * global once loaded, so unscoped `@media print` rules here would follow the user to the sales
 * report and the kitchen screens and break their printing too.
 */
export function printReportArea(): void {
  const body = document.body
  body.classList.add('inv-printing')
  const cleanup = () => {
    body.classList.remove('inv-printing')
    window.removeEventListener('afterprint', cleanup)
  }
  window.addEventListener('afterprint', cleanup)
  try {
    window.print()
  } finally {
    // afterprint does not fire in every browser (older Safari); make sure the class comes off.
    setTimeout(cleanup, 1000)
  }
}
