import React, { useState, useMemo, useEffect } from 'react'
import type {
  Ingredient,
  IngredientCategory,
  MeasurementUnit,
  StockStatus,
  StockTransaction,
  Supplier,
  InventoryItemType,
  TransactionType,
} from './inventoryTypes'
import { FOOD_CATEGORIES, PACKAGING_CATEGORIES, MEASUREMENT_UNITS } from './inventoryTypes'
import { getStandardFullStock } from './actualInventoryData'
import {
  fromBaseUnit,
  toBaseUnit,
  unitsConvert as doUnitsConvert,
  unitsMismatch as doUnitsMismatch,
} from './unitConversion'
import InventoryConfirmModal from './InventoryConfirmModal'
import { SearchableSelect } from './SearchableSelect'
import {
  Badge,
  Button,
  Card,
  Drawer,
  EmptyState,
  Field,
  Icon,
  MOVEMENT_TONE,
  Modal,
  Notice,
  Pagination,
  RowMenu,
  SearchInput,
  SectionHeader,
  Segmented,
  Select,
  StockMeter,
  StockStatusBadge,
  Toolbar,
  TypeBadge,
  cx,
  fieldAria,
  formatDate,
  formatQty,
  movementLabel,
} from './ui'

interface IngredientsTabProps {
  ingredients: Ingredient[]
  suppliers: Supplier[]
  transactions?: StockTransaction[]
  initialStatus?: string
  /** Single out one stock item on arrival — set by the Recipes tab's ingredient links */
  initialItemId?: string
  /** Fallback when a recipe names an item that is no longer in the stockroom */
  initialQuery?: string
  onAddIngredient: (item: Omit<Ingredient, 'id' | 'updatedAt' | 'status'>) => void
  onEditIngredient: (item: Ingredient) => void
  onDeleteIngredient: (id: string) => void
  onAdjustStock: (
    id: string,
    delta: number,
    reason: string,
    details?: { seller?: string; purchaseDate?: string; movementType?: TransactionType }
  ) => void
}

type StatusFilter = 'ALL' | 'ATTENTION' | StockStatus
type SortKey = 'DEFAULT' | 'NAME' | 'LOWEST'

const STATUS_FILTERS: StatusFilter[] = ['ALL', 'ATTENTION', 'IN_STOCK', 'LOW_STOCK', 'OUT_OF_STOCK']

/** Stock-out reasons and the ledger movement type each one records */
const DEDUCT_REASONS: { value: string; type: TransactionType }[] = [
  { value: 'Kitchen Consumption / Daily Usage', type: 'CONSUMPTION' },
  { value: 'Food Waste / Spoilage Deduction', type: 'WASTE' },
  { value: 'Packaging Damage / Defective Batch', type: 'WASTE' },
  { value: 'Kitchen Preparation Loss / Trim', type: 'WASTE' },
  { value: 'Physical Audit Count Reconciliation', type: 'ADJUSTMENT' },
  { value: 'Other Manual Adjustment', type: 'ADJUSTMENT' },
]

const PURCHASE_UNITS: { value: string; label: string }[] = [
  { value: 'kg', label: 'kg (kilograms)' },
  { value: 'g', label: 'g (grams)' },
  { value: 'L', label: 'L (liters)' },
  { value: 'ml', label: 'ml (milliliters)' },
  { value: 'pcs', label: 'pcs (pieces)' },
  { value: 'packs', label: 'packs' },
  { value: 'boxes', label: 'boxes' },
  { value: 'cans', label: 'cans' },
  { value: 'bottles', label: 'bottles' },
  { value: 'tins', label: 'tins' },
  { value: 'tub', label: 'tubs' },
  { value: 'sack', label: 'sacks' },
]

const PAGE_SIZE = 12

/**
 * Today's date, as the person in front of the screen reckons it.
 *
 * `toISOString()` is UTC, so in Manila (UTC+8) it still reads *yesterday* until 8am — a restock
 * booked in at 7am would have been filed under the previous day. These are local parts, so the
 * date always matches the wall calendar the stockroom works to.
 */
const today = () => {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** "Monday, 1 December 2026" — the restock date, written out so it cannot be misread. */
const todayLongForm = () =>
  new Date().toLocaleDateString('en-PH', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

export const IngredientsTab: React.FC<IngredientsTabProps> = ({
  ingredients,
  suppliers,
  transactions = [],
  initialStatus,
  initialItemId,
  initialQuery,
  onAddIngredient,
  onEditIngredient,
  onDeleteIngredient,
  onAdjustStock,
}) => {
  /* ------------------------------------------------------------ Filters */
  const normalizedInitial: StatusFilter = STATUS_FILTERS.includes(initialStatus as StatusFilter)
    ? (initialStatus as StatusFilter)
    : 'ALL'
  /** The item a recipe link pointed at, resolved to the name the search box filters on. */
  const focusedName = initialItemId
    ? ingredients.find((item) => item.id === initialItemId)?.name || initialQuery || ''
    : initialQuery || ''
  const [searchQuery, setSearchQuery] = useState(focusedName)
  const [selectedType, setSelectedType] = useState<'ALL' | InventoryItemType>('ALL')
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL')
  const [selectedStatus, setSelectedStatus] = useState<StatusFilter>(normalizedInitial)
  const [sortKey, setSortKey] = useState<SortKey>('DEFAULT')
  const [currentPage, setCurrentPage] = useState(1)

  useEffect(() => {
    setSelectedStatus(normalizedInitial)
    setCurrentPage(1)
  }, [normalizedInitial])

  // Arriving from a recipe link: narrow to that one item and drop any other filter.
  useEffect(() => {
    if (!focusedName) return
    setSearchQuery(focusedName)
    setSelectedType('ALL')
    setSelectedCategory('ALL')
    setCurrentPage(1)
  }, [focusedName])

  /* -------------------------------------------------------- Overlays */
  const [isAddModalOpen, setIsAddModalOpen] = useState(false)
  const [editingIngredient, setEditingIngredient] = useState<Ingredient | null>(null)
  const [deletingIngredientId, setDeletingIngredientId] = useState<string | null>(null)
  const [detailId, setDetailId] = useState<string | null>(null)

  /* ------------------------------------------------- Add / edit form */
  const [formItemType, setFormItemType] = useState<InventoryItemType>('FOOD')
  const [formName, setFormName] = useState('')
  const [formCategory, setFormCategory] = useState<IngredientCategory>('Seafoods')
  const [formBaseUnit, setFormBaseUnit] = useState<MeasurementUnit>('g')
  const [formCurrentStock, setFormCurrentStock] = useState<number | ''>('')
  const [formMinStock, setFormMinStock] = useState<number | ''>('')
  const [formReorderQty, setFormReorderQty] = useState<number | ''>('')
  const [formSupplierId, setFormSupplierId] = useState<string>('')
  const [formStorageNotes, setFormStorageNotes] = useState('')
  const [formErrors, setFormErrors] = useState<Record<string, string>>({})
  const [formTouched, setFormTouched] = useState(false)

  /* ------------------------------------------------ Stock movement form */
  const [isStockModalOpen, setIsStockModalOpen] = useState(false)
  const [stockModalMode, setStockModalMode] = useState<'PURCHASE' | 'DEDUCT'>('PURCHASE')
  const [selectedStockItemId, setSelectedStockItemId] = useState<string>('')
  const [purchaseQty, setPurchaseQty] = useState<number | ''>('')
  const [purchaseUnit, setPurchaseUnit] = useState<string>('kg')
  const [sellerMarket, setSellerMarket] = useState<string>('')
  const [deductQty, setDeductQty] = useState<number | ''>('')
  const [deductReason, setDeductReason] = useState<string>(DEDUCT_REASONS[0].value)
  const [stockErrors, setStockErrors] = useState<Record<string, string>>({})

  /* ------------------------------------------------------- Derived data */
  const foodCount = useMemo(() => ingredients.filter((i) => (i.itemType || 'FOOD') === 'FOOD').length, [ingredients])
  const packagingCount = ingredients.length - foodCount

  const categoryStats = useMemo(() => {
    const map = new Map<string, { count: number; attention: number }>()
    ingredients.forEach((i) => {
      const cur = map.get(i.category) || { count: 0, attention: 0 }
      cur.count += 1
      if (i.status !== 'IN_STOCK') cur.attention += 1
      map.set(i.category, cur)
    })
    return map
  }, [ingredients])

  const availableCategories = useMemo(() => {
    if (selectedType === 'FOOD') return FOOD_CATEGORIES
    if (selectedType === 'PACKAGING') return PACKAGING_CATEGORIES
    return [...FOOD_CATEGORIES, ...PACKAGING_CATEGORIES]
  }, [selectedType])

  const filteredIngredients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const list = ingredients.filter((item) => {
      const itemType = item.itemType || 'FOOD'
      const matchesType = selectedType === 'ALL' || itemType === selectedType
      const matchesSearch =
        !q ||
        item.name.toLowerCase().includes(q) ||
        (item.storageNotes || '').toLowerCase().includes(q) ||
        (item.supplierName || '').toLowerCase().includes(q)
      const matchesCategory = selectedCategory === 'ALL' || item.category === selectedCategory
      const matchesStatus =
        selectedStatus === 'ALL' ||
        (selectedStatus === 'ATTENTION' ? item.status !== 'IN_STOCK' : item.status === selectedStatus)
      return matchesType && matchesSearch && matchesCategory && matchesStatus
    })
    if (sortKey === 'NAME') return [...list].sort((a, b) => a.name.localeCompare(b.name))
    if (sortKey === 'LOWEST') {
      const ratio = (i: Ingredient) => (i.minStockLevel > 0 ? i.currentStock / i.minStockLevel : i.currentStock > 0 ? 99 : 0)
      return [...list].sort((a, b) => ratio(a) - ratio(b))
    }
    return list
  }, [ingredients, selectedType, searchQuery, selectedCategory, selectedStatus, sortKey])

  const totalPages = Math.max(1, Math.ceil(filteredIngredients.length / PAGE_SIZE))
  const page = Math.min(currentPage, totalPages)
  const paginatedIngredients = filteredIngredients.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  const hasActiveFilters =
    Boolean(searchQuery) || selectedType !== 'ALL' || selectedCategory !== 'ALL' || selectedStatus !== 'ALL'

  const clearFilters = () => {
    setSearchQuery('')
    setSelectedType('ALL')
    setSelectedCategory('ALL')
    setSelectedStatus('ALL')
    setCurrentPage(1)
  }

  const pickCategory = (type: 'ALL' | InventoryItemType, category: string) => {
    setSelectedType(type)
    setSelectedCategory(category)
    setCurrentPage(1)
  }

  const detailItem = useMemo(() => ingredients.find((i) => i.id === detailId) || null, [ingredients, detailId])
  const detailMovements = useMemo(
    () =>
      detailId
        ? transactions
            .filter((t) => t.ingredientId === detailId)
            .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
            .slice(0, 6)
        : [],
    [transactions, detailId]
  )

  /* ------------------------------------------------- Add / edit handlers */
  const resetForm = (itemType: InventoryItemType = 'FOOD') => {
    setFormItemType(itemType)
    setFormName('')
    setFormCategory(itemType === 'FOOD' ? 'Seafoods' : 'Trays, Bowls & Containers')
    setFormBaseUnit(itemType === 'FOOD' ? 'g' : 'pcs')
    setFormCurrentStock('')
    setFormMinStock('')
    setFormReorderQty('')
    setFormSupplierId('')
    setFormStorageNotes('')
    setFormErrors({})
    setFormTouched(false)
  }

  const handleOpenAddModal = (defaultType?: InventoryItemType) => {
    const targetType = defaultType || (selectedType === 'PACKAGING' ? 'PACKAGING' : 'FOOD')
    resetForm(targetType)
    setIsAddModalOpen(true)
  }

  const handleOpenEditModal = (item: Ingredient) => {
    setDetailId(null)
    setEditingIngredient(item)
    setFormItemType(item.itemType || 'FOOD')
    setFormName(item.name)
    setFormCategory(item.category)
    setFormBaseUnit(item.baseUnit)
    setFormCurrentStock(item.currentStock)
    setFormMinStock(item.minStockLevel)
    setFormReorderQty(item.preferredRestockQty)
    setFormSupplierId(item.supplierId || '')
    setFormStorageNotes(item.storageNotes || '')
    setFormErrors({})
    setFormTouched(false)
  }

  const closeItemForm = () => {
    setIsAddModalOpen(false)
    setEditingIngredient(null)
  }

  const handleItemTypeSwitch = (type: InventoryItemType) => {
    if (formItemType === type) return
    setFormItemType(type)
    if (type === 'FOOD') {
      setFormCategory('Seafoods')
      setFormBaseUnit('g')
    } else {
      setFormCategory('Trays, Bowls & Containers')
      setFormBaseUnit('pcs')
    }
  }

  const computeFormErrors = () => {
    const errors: Record<string, string> = {}
    const noun = formItemType === 'FOOD' ? 'ingredient' : 'packaging item'
    if (!formName.trim()) errors.name = `Enter a name for this ${noun}.`
    else {
      const dupe = ingredients.find(
        (i) => i.name.trim().toLowerCase() === formName.trim().toLowerCase() && i.id !== editingIngredient?.id
      )
      if (dupe) errors.name = `"${dupe.name}" already exists in the catalog.`
    }
    if (formCurrentStock !== '' && Number(formCurrentStock) < 0) errors.currentStock = 'Stock cannot be negative.'
    if (formMinStock === '') errors.minStock = 'Enter the minimum level (0 is allowed).'
    else if (Number(formMinStock) < 0) errors.minStock = 'Minimum level cannot be negative.'
    if (formReorderQty === '') errors.reorderQty = 'Enter how much you usually reorder.'
    else if (Number(formReorderQty) <= 0) errors.reorderQty = 'Reorder quantity must be more than 0.'
    return errors
  }

  // Re-validate as the user types once they have tried to submit
  useEffect(() => {
    if (formTouched) setFormErrors(computeFormErrors())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formTouched, formName, formCurrentStock, formMinStock, formReorderQty, formItemType])

  const handleSaveIngredient = (e: React.FormEvent) => {
    e.preventDefault()
    setFormTouched(true)
    const errors = computeFormErrors()
    setFormErrors(errors)
    if (Object.keys(errors).length > 0) {
      const first = Object.keys(errors)[0]
      document.getElementById(`ing-${first}`)?.focus()
      return
    }

    const selectedSupplier = suppliers.find((s) => s.id === formSupplierId)

    if (editingIngredient) {
      const updatedStock = Number(formCurrentStock) || 0
      const minLevel = Number(formMinStock) || 0
      let computedStatus: StockStatus = 'IN_STOCK'
      if (updatedStock <= 0) computedStatus = 'OUT_OF_STOCK'
      else if (updatedStock <= minLevel) computedStatus = 'LOW_STOCK'

      onEditIngredient({
        ...editingIngredient,
        name: formName.trim(),
        itemType: formItemType,
        category: formCategory,
        baseUnit: formBaseUnit,
        currentStock: updatedStock,
        minStockLevel: minLevel,
        preferredRestockQty: Number(formReorderQty) || 0,
        supplierId: formSupplierId || undefined,
        supplierName: selectedSupplier ? selectedSupplier.name : undefined,
        storageNotes: formStorageNotes.trim() || undefined,
        status: computedStatus,
        updatedAt: new Date().toISOString(),
      })
      setEditingIngredient(null)
    } else {
      onAddIngredient({
        name: formName.trim(),
        itemType: formItemType,
        category: formCategory,
        baseUnit: formBaseUnit,
        currentStock: Number(formCurrentStock) || 0,
        minStockLevel: Number(formMinStock) || 0,
        preferredRestockQty: Number(formReorderQty) || 0,
        supplierId: formSupplierId || undefined,
        supplierName: selectedSupplier ? selectedSupplier.name : undefined,
        storageNotes: formStorageNotes.trim() || undefined,
      })
      setIsAddModalOpen(false)
    }
    resetForm()
  }

  /* ---------------------------------------------- Stock movement handlers */
  const defaultPurchaseUnit = (item: Ingredient): string => {
    const fullBase = getStandardFullStock(item)
    if (item.baseUnit === 'g' && fullBase >= 1000) return 'kg'
    return item.baseUnit
  }

  const getRecommendedRestockBaseQty = (item: Ingredient): number => {
    const fullBase = getStandardFullStock(item)
    const shortfall = Math.round((fullBase - item.currentStock) * 1000) / 1000
    return shortfall > 0 ? shortfall : fullBase
  }

  const handleQuickRestockItem = (item: Ingredient) => {
    const fullBase = getStandardFullStock(item)
    const deltaBase = getRecommendedRestockBaseQty(item)
    const unit = defaultPurchaseUnit(item)
    const qtyInUnit = fromBaseUnit(deltaBase, unit, item.baseUnit)
    const conversionNote = doUnitsConvert(unit, item.baseUnit)
      ? ` (${formatQty(qtyInUnit)} ${unit} converted to ${formatQty(deltaBase)} ${item.baseUnit})`
      : ''
    const sellerNote = item.supplierName ? ` from ${item.supplierName}` : ''
    const targetNote =
      item.currentStock < fullBase
        ? `Quick restock to standard full stock (${formatQty(fullBase)} ${item.baseUnit})`
        : `Quick restock (+${formatQty(deltaBase)} ${item.baseUnit})`
    const reasonText = `${targetNote}: Purchased ${formatQty(qtyInUnit)} ${unit}${conversionNote}${sellerNote} • Date: ${today()}`

    onAdjustStock(item.id, deltaBase, reasonText, {
      seller: item.supplierName || undefined,
      movementType: 'STOCK_RECEIVED',
    })
  }

  const handleOpenStockModal = (item?: Ingredient, mode: 'PURCHASE' | 'DEDUCT' = 'PURCHASE') => {
    const targetItem = item || (ingredients.length > 0 ? ingredients[0] : null)
    if (targetItem) {
      const unit = defaultPurchaseUnit(targetItem)
      const recBase = getRecommendedRestockBaseQty(targetItem)
      setSelectedStockItemId(targetItem.id)
      setPurchaseUnit(unit)
      setPurchaseQty(mode === 'PURCHASE' ? fromBaseUnit(recBase, unit, targetItem.baseUnit) : '')
      setSellerMarket(targetItem.supplierName || '')
    } else {
      setSelectedStockItemId('')
      setPurchaseUnit('kg')
      setPurchaseQty('')
      setSellerMarket('')
    }
    setDeductQty('')
    setStockModalMode(mode)
    setDeductReason(DEDUCT_REASONS[0].value)
    setStockErrors({})
    setDetailId(null)
    setIsStockModalOpen(true)
  }

  const selectedStockItem = useMemo(
    () => ingredients.find((i) => i.id === selectedStockItemId) || null,
    [ingredients, selectedStockItemId]
  )

  const quickRestockPresets = useMemo(() => {
    if (!selectedStockItem) return []
    const baseUnit = selectedStockItem.baseUnit
    const fullBase = getStandardFullStock(selectedStockItem)
    const reorderBase =
      selectedStockItem.preferredRestockQty > 0 ? selectedStockItem.preferredRestockQty : fullBase
    const shortfallBase = Math.max(0, Math.round((fullBase - selectedStockItem.currentStock) * 1000) / 1000)
    const isDiscrete = !['g', 'kg', 'ml', 'L'].includes(baseUnit)
    const halfBase = isDiscrete
      ? Math.max(1, Math.round(fullBase / 2))
      : Math.round((fullBase / 2) * 1000) / 1000
    const doubleBase = fullBase * 2

    const presetUnit =
      purchaseUnit && !doUnitsMismatch(purchaseUnit, baseUnit)
        ? purchaseUnit
        : defaultPurchaseUnit(selectedStockItem)

    const items: Array<{ id: string; label: string; baseQty: number; unitQty: number; unit: string; hint: string }> = []
    const seen = new Set<number>()

    const pushPreset = (id: string, label: string, baseQty: number, hint: string) => {
      if (!(baseQty > 0) || seen.has(baseQty)) return
      seen.add(baseQty)
      items.push({
        id,
        label,
        baseQty,
        unitQty: fromBaseUnit(baseQty, presetUnit, baseUnit),
        unit: presetUnit,
        hint,
      })
    }

    if (shortfallBase > 0 && shortfallBase < fullBase) {
      pushPreset(
        'fill-full',
        'Fill to full',
        shortfallBase,
        `Tops up balance to ${formatQty(fullBase)} ${baseUnit}`
      )
    }

    pushPreset(
      'full-stock',
      shortfallBase === fullBase ? 'Full stock' : '+Full stock',
      fullBase,
      `Standard full stock (${formatQty(fullBase)} ${baseUnit})`
    )

    if (reorderBase !== fullBase) {
      pushPreset(
        'reorder-qty',
        '+Reorder qty',
        reorderBase,
        `Standard reorder batch (${formatQty(reorderBase)} ${baseUnit})`
      )
    }

    pushPreset('half-full', '+½ full', halfBase, `Half of standard full stock`)
    pushPreset('double-full', '+2× full', doubleBase, `Double standard full stock`)

    return items
  }, [selectedStockItem, purchaseUnit])

  const purchaseDelta =
    selectedStockItem && Number(purchaseQty) > 0
      ? toBaseUnit(Number(purchaseQty), purchaseUnit, selectedStockItem.baseUnit)
      : 0
  const unitsConvert = selectedStockItem
    ? doUnitsConvert(purchaseUnit, selectedStockItem.baseUnit)
    : false
  const unitsMismatch = Boolean(
    selectedStockItem && doUnitsMismatch(purchaseUnit, selectedStockItem.baseUnit)
  )

  const handleConfirmStockModal = (e: React.FormEvent) => {
    e.preventDefault()
    const errors: Record<string, string> = {}

    if (!selectedStockItem) {
      setStockErrors({ item: 'Choose the item this movement is for.' })
      return
    }

    if (stockModalMode === 'PURCHASE') {
      const qVal = Number(purchaseQty)
      if (purchaseQty === '' || isNaN(qVal) || qVal <= 0) errors.purchaseQty = 'Enter a quantity greater than 0.'
      if (!purchaseUnit) errors.purchaseUnit = 'Choose the unit you bought in.'
      setStockErrors(errors)
      if (Object.keys(errors).length) return

      const finalDelta = toBaseUnit(qVal, purchaseUnit, selectedStockItem.baseUnit)
      const conversionNote = unitsConvert
        ? ` (${qVal} ${purchaseUnit} converted to ${finalDelta.toLocaleString()} ${selectedStockItem.baseUnit})`
        : ''
      const sellerNote = sellerMarket.trim() ? ` from ${sellerMarket.trim()}` : ''
      // Read at submit, not at open: a modal left sitting across midnight must not file yesterday.
      const reasonText = `Purchased ${qVal} ${purchaseUnit}${conversionNote}${sellerNote} • Date: ${today()}`

      // No date is sent: the ledger stamps the movement with the moment it was actually recorded.
      onAdjustStock(selectedStockItem.id, finalDelta, reasonText, {
        seller: sellerMarket.trim() || undefined,
        movementType: 'STOCK_RECEIVED',
      })
    } else {
      const dVal = Number(deductQty)
      if (deductQty === '' || isNaN(dVal) || dVal <= 0) errors.deductQty = 'Enter a quantity greater than 0.'
      else if (selectedStockItem.currentStock - dVal < 0)
        errors.deductQty = `Only ${formatQty(selectedStockItem.currentStock)} ${selectedStockItem.baseUnit} is on hand.`
      setStockErrors(errors)
      if (Object.keys(errors).length) return

      const reasonMeta = DEDUCT_REASONS.find((r) => r.value === deductReason)
      onAdjustStock(
        selectedStockItem.id,
        -dVal,
        `Stock Deduction: ${deductReason} (-${dVal} ${selectedStockItem.baseUnit})`,
        { movementType: reasonMeta?.type ?? 'ADJUSTMENT' }
      )
    }
    setIsStockModalOpen(false)
  }

  /* ------------------------------------------------------------- Render */
  const formUnit = formBaseUnit

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Items"
        description="Food ingredients and packaging materials, with live stock levels."
        actions={
          <>
            <Button
              variant="secondary"
              icon="restock"
              onClick={() => handleOpenStockModal()}
              disabled={ingredients.length === 0}
            >
              Record stock
            </Button>
            <Button variant="primary" icon="plus" onClick={() => handleOpenAddModal()}>
              Add item
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[240px_minmax(0,1fr)]">
        {/* Category navigation */}
        <Card className="hidden lg:block lg:sticky lg:top-4">
          <nav className="inv-cat-list" aria-label="Categories">
            <button
              type="button"
              className="inv-cat"
              aria-pressed={selectedType === 'ALL' && selectedCategory === 'ALL'}
              onClick={() => pickCategory('ALL', 'ALL')}
            >
              <span>All items</span>
              <span className="inv-cat-count">{ingredients.length}</span>
            </button>
            {(
              [
                { type: 'FOOD' as const, label: 'Food', total: foodCount, cats: FOOD_CATEGORIES },
                { type: 'PACKAGING' as const, label: 'Packaging', total: packagingCount, cats: PACKAGING_CATEGORIES },
              ]
            ).map((group) => (
              <React.Fragment key={group.type}>
                <button
                  type="button"
                  className="inv-cat mt-2 font-semibold"
                  aria-pressed={selectedType === group.type && selectedCategory === 'ALL'}
                  onClick={() => pickCategory(group.type, 'ALL')}
                >
                  <span>{group.label}</span>
                  <span className="inv-cat-count">{group.total}</span>
                </button>
                {group.cats.map((cat) => {
                  const stat = categoryStats.get(cat)
                  if (!stat) return null
                  return (
                    <button
                      key={cat}
                      type="button"
                      className="inv-cat pl-5"
                      aria-pressed={selectedCategory === cat}
                      onClick={() => pickCategory(group.type, cat)}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="truncate">{cat}</span>
                        {stat.attention > 0 && (
                          <span className="inv-cat-alert" title={`${stat.attention} need attention`} />
                        )}
                      </span>
                      <span className="inv-cat-count">{stat.count}</span>
                    </button>
                  )
                })}
              </React.Fragment>
            ))}
          </nav>
        </Card>

        {/* Table */}
        <Card className="overflow-hidden">
          <Toolbar>
            <SearchInput
              label="Search items"
              placeholder="Search by name, supplier or storage note"
              value={searchQuery}
              onChange={(v) => {
                setSearchQuery(v)
                setCurrentPage(1)
              }}
            />
            <div className="lg:hidden">
              <Segmented
                label="Item type"
                value={selectedType}
                onChange={(v) => pickCategory(v, 'ALL')}
                options={[
                  { value: 'ALL', label: 'All' },
                  { value: 'FOOD', label: 'Food' },
                  { value: 'PACKAGING', label: 'Packaging' },
                ]}
              />
            </div>
            <Select
              ariaLabel="Category"
              className="w-full sm:w-auto lg:hidden"
              value={selectedCategory}
              onChange={(v) => {
                setSelectedCategory(v)
                setCurrentPage(1)
              }}
              options={[
                { value: 'ALL', label: 'All categories' },
                ...availableCategories.map((cat) => ({
                  value: cat,
                  label: cat,
                  count: categoryStats.get(cat)?.count ?? 0,
                })),
              ]}
            />
            <Select<StatusFilter>
              ariaLabel="Stock status"
              className="w-full sm:w-auto"
              value={selectedStatus}
              onChange={(v) => {
                setSelectedStatus(v)
                setCurrentPage(1)
              }}
              options={[
                { value: 'ALL', label: 'All statuses' },
                { value: 'ATTENTION', label: 'Needs attention' },
                { value: 'IN_STOCK', label: 'In stock' },
                { value: 'LOW_STOCK', label: 'Low stock' },
                { value: 'OUT_OF_STOCK', label: 'Out of stock' },
              ]}
            />
            <Select<SortKey>
              ariaLabel="Sort"
              className="w-full sm:w-auto"
              value={sortKey}
              onChange={setSortKey}
              options={[
                { value: 'DEFAULT', label: 'Sort: Recently added' },
                { value: 'NAME', label: 'Sort: Name A–Z' },
                { value: 'LOWEST', label: 'Sort: Lowest stock first' },
              ]}
            />
          </Toolbar>

          {hasActiveFilters && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--inv-border)] bg-[var(--inv-surface-2)] px-4 py-2 text-[13px] text-[var(--inv-text-3)]">
              <span aria-live="polite">
                Showing <b className="font-semibold text-[var(--inv-text)]">{filteredIngredients.length}</b> of{' '}
                {ingredients.length} items
                {selectedCategory !== 'ALL' && <> in {selectedCategory}</>}
              </span>
              <button type="button" className="inv-link" onClick={clearFilters}>
                Clear filters
              </button>
            </div>
          )}

          {paginatedIngredients.length === 0 ? (
            ingredients.length === 0 ? (
              <EmptyState
                icon="box"
                title="No items yet"
                description="Add your first food ingredient or packaging material to start tracking stock."
                action={
                  <>
                    <Button variant="primary" icon="plus" onClick={() => handleOpenAddModal('FOOD')}>
                      Add food ingredient
                    </Button>
                    <Button variant="secondary" onClick={() => handleOpenAddModal('PACKAGING')}>
                      Add packaging
                    </Button>
                  </>
                }
              />
            ) : (
              <EmptyState
                icon="search"
                title="No matching items"
                description="Try a different search term or clear the filters to see all items."
                action={
                  <Button variant="secondary" onClick={clearFilters}>
                    Clear filters
                  </Button>
                }
              />
            )
          ) : (
            <div className="inv-table-wrap">
              <table className="inv-table">
                <thead>
                  <tr>
                    <th scope="col">Item</th>
                    <th scope="col" className="hidden md:table-cell">Type</th>
                    <th scope="col" className="is-num">On hand</th>
                    <th scope="col" className="hidden xl:table-cell">Level</th>
                    <th scope="col" className="is-num hidden sm:table-cell">Minimum</th>
                    <th scope="col">Status</th>
                    <th scope="col" className="is-actions">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedIngredients.map((item) => (
                    <tr
                      key={item.id}
                      className={cx(
                        item.status === 'LOW_STOCK' && 'is-attention',
                        item.status === 'OUT_OF_STOCK' && 'is-critical'
                      )}
                    >
                      <td className="max-w-[280px]">
                        <button type="button" className="inv-row-link block max-w-full truncate" onClick={() => setDetailId(item.id)}>
                          {item.name}
                        </button>
                        <div className="inv-cell-secondary truncate">
                          {item.category}
                          {item.supplierName && <> · {item.supplierName}</>}
                        </div>
                      </td>
                      <td className="hidden md:table-cell">
                        <TypeBadge itemType={item.itemType} />
                      </td>
                      <td className="is-num">
                        <span className="font-semibold text-[var(--inv-text)]">{formatQty(item.currentStock)}</span>{' '}
                        <span className="text-[var(--inv-text-3)]">{item.baseUnit}</span>
                      </td>
                      <td className="hidden xl:table-cell">
                        <StockMeter
                          compact
                          current={item.currentStock}
                          min={item.minStockLevel}
                          unit={item.baseUnit}
                          status={item.status}
                        />
                      </td>
                      <td className="is-num hidden text-[var(--inv-text-3)] sm:table-cell">
                        {formatQty(item.minStockLevel)} {item.baseUnit}
                      </td>
                      <td>
                        <StockStatusBadge status={item.status} />
                      </td>
                      <td className="is-actions">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            icon="restock"
                            className="hidden sm:inline-flex"
                            onClick={() => handleOpenStockModal(item, 'PURCHASE')}
                            aria-label={`Restock ${item.name}`}
                          >
                            Restock
                          </Button>
                          <RowMenu
                            label={`More actions for ${item.name}`}
                            items={[
                              { label: 'View details', icon: 'eye', onSelect: () => setDetailId(item.id) },
                              { label: 'Edit item', icon: 'edit', onSelect: () => handleOpenEditModal(item) },
                              {
                                label:
                                  item.currentStock < getStandardFullStock(item)
                                    ? `Quick restock to full (+${formatQty(getRecommendedRestockBaseQty(item))} ${item.baseUnit})`
                                    : `Quick restock (+${formatQty(getRecommendedRestockBaseQty(item))} ${item.baseUnit})`,
                                icon: 'restock',
                                onSelect: () => handleQuickRestockItem(item),
                              },
                              { label: 'Restock…', icon: 'restock', onSelect: () => handleOpenStockModal(item, 'PURCHASE') },
                              { label: 'Record usage or loss', icon: 'usage', onSelect: () => handleOpenStockModal(item, 'DEDUCT') },
                              {
                                label: 'Delete item',
                                icon: 'trash',
                                danger: true,
                                separatorBefore: true,
                                onSelect: () => setDeletingIngredientId(item.id),
                              },
                            ]}
                          />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={filteredIngredients.length}
            onChange={setCurrentPage}
            noun="items"
          />
        </Card>
      </div>

      {/* Item details drawer */}
      <Drawer
        open={Boolean(detailItem)}
        onClose={() => setDetailId(null)}
        title={detailItem?.name ?? ''}
        description={
          detailItem && (
            <span className="mt-1 flex flex-wrap items-center gap-2">
              <TypeBadge itemType={detailItem.itemType} />
              <StockStatusBadge status={detailItem.status} />
            </span>
          )
        }
        footer={
          detailItem && (
            <>
              <Button
                variant="danger-ghost"
                icon="trash"
                className="mr-auto"
                onClick={() => {
                  setDeletingIngredientId(detailItem.id)
                }}
              >
                Delete
              </Button>
              <Button variant="secondary" icon="edit" onClick={() => handleOpenEditModal(detailItem)}>
                Edit
              </Button>
              <Button variant="primary" icon="restock" onClick={() => handleOpenStockModal(detailItem, 'PURCHASE')}>
                Restock
              </Button>
            </>
          )
        }
      >
        {detailItem && (
          <div className="space-y-6">
            <div className="rounded-xl border border-[var(--inv-border)] p-4">
              <p className="text-[13px] text-[var(--inv-text-3)]">On hand</p>
              <p className="mt-1 text-[28px] font-bold leading-tight tracking-tight text-[var(--inv-text)]">
                {formatQty(detailItem.currentStock)}{' '}
                <span className="text-base font-medium text-[var(--inv-text-3)]">{detailItem.baseUnit}</span>
              </p>
              <div className="mt-3">
                <StockMeter
                  current={detailItem.currentStock}
                  min={detailItem.minStockLevel}
                  unit={detailItem.baseUnit}
                  status={detailItem.status}
                />
              </div>
              <p className="mt-2 text-[13px] text-[var(--inv-text-3)]">
                Minimum {formatQty(detailItem.minStockLevel)} {detailItem.baseUnit} · Standard full stock{' '}
                {formatQty(getStandardFullStock(detailItem))} {detailItem.baseUnit}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  icon="restock"
                  onClick={() => handleQuickRestockItem(detailItem)}
                >
                  {detailItem.currentStock < getStandardFullStock(detailItem)
                    ? `Quick restock to full (+${formatQty(getRecommendedRestockBaseQty(detailItem))} ${detailItem.baseUnit})`
                    : `Quick restock (+${formatQty(getRecommendedRestockBaseQty(detailItem))} ${detailItem.baseUnit})`}
                </Button>
                <Button size="sm" variant="secondary" icon="usage" onClick={() => handleOpenStockModal(detailItem, 'DEDUCT')}>
                  Record usage
                </Button>
              </div>
            </div>

            <dl className="inv-dl">
              <div>
                <dt>Category</dt>
                <dd>{detailItem.category}</dd>
              </div>
              <div>
                <dt>Base unit</dt>
                <dd>{detailItem.baseUnit}</dd>
              </div>
              <div>
                <dt>Standard full stock</dt>
                <dd>
                  {formatQty(getStandardFullStock(detailItem))} {detailItem.baseUnit}
                </dd>
              </div>
              <div>
                <dt>Reorder quantity</dt>
                <dd>
                  {formatQty(detailItem.preferredRestockQty)} {detailItem.baseUnit}
                </dd>
              </div>
              <div>
                <dt>Supplier</dt>
                <dd>{detailItem.supplierName || '—'}</dd>
              </div>
              <div>
                <dt>Last restocked</dt>
                <dd>{detailItem.lastRestockedAt ? formatDate(detailItem.lastRestockedAt) : '—'}</dd>
              </div>
              <div>
                <dt>Last updated</dt>
                <dd>{formatDate(detailItem.updatedAt)}</dd>
              </div>
            </dl>

            {detailItem.storageNotes && (
              <div>
                <h3 className="mb-1.5 text-sm font-semibold text-[var(--inv-text)]">Storage notes</h3>
                <p className="text-sm leading-relaxed text-[var(--inv-text-2)]">{detailItem.storageNotes}</p>
              </div>
            )}

            <div>
              <h3 className="mb-2 text-sm font-semibold text-[var(--inv-text)]">Recent movements</h3>
              {detailMovements.length === 0 ? (
                <p className="text-sm text-[var(--inv-text-3)]">No stock movements recorded for this item yet.</p>
              ) : (
                <ul className="divide-y divide-[var(--inv-border)] rounded-xl border border-[var(--inv-border)]">
                  {detailMovements.map((tx) => (
                    <li key={tx.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                      <div className="min-w-0">
                        <Badge tone={MOVEMENT_TONE[tx.type] ?? 'neutral'}>{movementLabel(tx.type)}</Badge>
                        <p className="mt-1 text-[13px] text-[var(--inv-text-3)]">{formatDate(tx.timestamp, true)}</p>
                      </div>
                      <span
                        className={cx(
                          'shrink-0 text-sm font-semibold',
                          tx.quantityDelta > 0 ? 'text-[var(--inv-success)]' : 'text-[var(--inv-text)]'
                        )}
                      >
                        {tx.quantityDelta > 0 ? '+' : '−'}
                        {formatQty(Math.abs(tx.quantityDelta))} {tx.unit}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </Drawer>

      {/* Add / edit item */}
      <Modal
        open={isAddModalOpen || Boolean(editingIngredient)}
        onClose={closeItemForm}
        size="lg"
        title={editingIngredient ? `Edit ${editingIngredient.name}` : 'Add item'}
        description={
          editingIngredient
            ? 'Update details, stock levels and supplier.'
            : 'Register a food ingredient or packaging material.'
        }
        onSubmit={handleSaveIngredient}
        footer={
          <>
            <Button variant="secondary" onClick={closeItemForm}>
              Cancel
            </Button>
            <Button variant="primary" type="submit">
              {editingIngredient ? 'Save changes' : formItemType === 'PACKAGING' ? 'Add packaging' : 'Add ingredient'}
            </Button>
          </>
        }
      >
        <div className="inv-form-section">
          <p className="inv-form-section-title" id="ing-type-label">
            Item type
          </p>
          <div className="inv-choice-group" role="radiogroup" aria-labelledby="ing-type-label">
            {(
              [
                { value: 'FOOD', title: 'Food ingredient', desc: 'Seafood, produce, sauces, dairy' },
                { value: 'PACKAGING', title: 'Packaging material', desc: 'Trays, bowls, bags, cutlery, stickers' },
              ] as const
            ).map((o) => (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={formItemType === o.value}
                className="inv-choice"
                onClick={() => handleItemTypeSwitch(o.value)}
              >
                <span className="inv-choice-title">{o.title}</span>
                <span className="inv-choice-desc">{o.desc}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="inv-form-section space-y-4">
          <p className="inv-form-section-title">Details</p>
          <Field label="Name" htmlFor="ing-name" required error={formErrors.name}>
            <input
              {...fieldAria('ing-name', formErrors.name)}
              type="text"
              className="inv-input"
              autoComplete="off"
              placeholder={formItemType === 'FOOD' ? 'e.g. Fresh white shrimp' : 'e.g. Paper bowl 500 ml'}
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
            />
          </Field>
          <div className="inv-grid-2">
            <Field label="Category" htmlFor="ing-category" required>
              <select
                id="ing-category"
                className="inv-select"
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value as IngredientCategory)}
              >
                {(formItemType === 'FOOD' ? FOOD_CATEGORIES : PACKAGING_CATEGORIES).map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label="Base unit"
              htmlFor="ing-unit"
              required
              hint="The unit stock is counted in."
            >
              <select
                {...fieldAria('ing-unit', undefined, true)}
                className="inv-select"
                value={formBaseUnit}
                onChange={(e) => setFormBaseUnit(e.target.value as MeasurementUnit)}
              >
                {MEASUREMENT_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </div>

        <div className="inv-form-section space-y-4">
          <p className="inv-form-section-title">Stock levels</p>
          <div className="inv-grid-2">
            <Field
              label={editingIngredient ? 'Current stock' : 'Opening stock'}
              htmlFor="ing-currentStock"
              optional={!editingIngredient}
              error={formErrors.currentStock}
              hint={editingIngredient ? 'To log a restock or usage, use Restock instead.' : 'Leave empty to start at 0.'}
            >
              <div className="inv-input-group">
                <input
                  {...fieldAria('ing-currentStock', formErrors.currentStock, true)}
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  className="inv-input"
                  placeholder="0"
                  value={formCurrentStock}
                  onChange={(e) => setFormCurrentStock(e.target.value === '' ? '' : Number(e.target.value))}
                />
                <span className="inv-input-suffix">{formUnit}</span>
              </div>
            </Field>
            <div className="hidden sm:block" />
            <Field
              label="Minimum level"
              htmlFor="ing-minStock"
              required
              error={formErrors.minStock}
              hint="Marked as low stock at or below this."
            >
              <div className="inv-input-group">
                <input
                  {...fieldAria('ing-minStock', formErrors.minStock, true)}
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  className="inv-input"
                  placeholder={formItemType === 'PACKAGING' ? '50' : '1000'}
                  value={formMinStock}
                  onChange={(e) => setFormMinStock(e.target.value === '' ? '' : Number(e.target.value))}
                />
                <span className="inv-input-suffix">{formUnit}</span>
              </div>
            </Field>
            <Field
              label="Reorder quantity"
              htmlFor="ing-reorderQty"
              required
              error={formErrors.reorderQty}
              hint="How much you usually buy at once."
            >
              <div className="inv-input-group">
                <input
                  {...fieldAria('ing-reorderQty', formErrors.reorderQty, true)}
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  className="inv-input"
                  placeholder={formItemType === 'PACKAGING' ? '200' : '5000'}
                  value={formReorderQty}
                  onChange={(e) => setFormReorderQty(e.target.value === '' ? '' : Number(e.target.value))}
                />
                <span className="inv-input-suffix">{formUnit}</span>
              </div>
            </Field>
          </div>
        </div>

        <div className="inv-form-section space-y-4">
          <p className="inv-form-section-title">Supplier and storage</p>
          <Field label="Preferred supplier" htmlFor="ing-supplier" optional>
            <select
              id="ing-supplier"
              className="inv-select"
              value={formSupplierId}
              onChange={(e) => setFormSupplierId(e.target.value)}
            >
              <option value="">No preferred supplier</option>
              {suppliers.map((sup) => (
                <option key={sup.id} value={sup.id}>
                  {sup.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Storage and handling notes" htmlFor="ing-notes" optional>
            <textarea
              id="ing-notes"
              rows={2}
              className="inv-textarea"
              placeholder={
                formItemType === 'FOOD'
                  ? 'e.g. Keep in walk-in freezer at -18°C. Shelf life 14 days.'
                  : 'e.g. Dry packaging rack, cartons of 500 pcs.'
              }
              value={formStorageNotes}
              onChange={(e) => setFormStorageNotes(e.target.value)}
            />
          </Field>
        </div>
      </Modal>

      {/* Restock / usage */}
      <Modal
        open={isStockModalOpen}
        onClose={() => setIsStockModalOpen(false)}
        title={stockModalMode === 'PURCHASE' ? 'Restock item' : 'Record usage or loss'}
        description={
          stockModalMode === 'PURCHASE'
            ? 'Add newly purchased stock to the balance.'
            : 'Remove stock used in the kitchen, wasted, or corrected after a count.'
        }
        onSubmit={handleConfirmStockModal}
        footer={
          <>
            <Button variant="secondary" onClick={() => setIsStockModalOpen(false)}>
              Cancel
            </Button>
            <Button variant={stockModalMode === 'PURCHASE' ? 'primary' : 'danger'} type="submit">
              {stockModalMode === 'PURCHASE' ? 'Add to stock' : 'Remove from stock'}
            </Button>
          </>
        }
      >
        <div className="space-y-5">
          <Segmented
            label="Movement direction"
            value={stockModalMode}
            onChange={(m) => {
              setStockModalMode(m)
              setStockErrors({})
            }}
            options={[
              { value: 'PURCHASE', label: 'Stock in' },
              { value: 'DEDUCT', label: 'Stock out' },
            ]}
          />

          <Field label="Item" htmlFor="stk-item" required error={stockErrors.item}>
            <SearchableSelect
              id="stk-item"
              size="md"
              ariaLabel="Item"
              value={selectedStockItemId}
              placeholder="Choose an item"
              searchPlaceholder="Search items…"
              options={[
                ...ingredients
                  .filter((i) => (i.itemType || 'FOOD') === 'FOOD')
                  .map((item) => ({
                    value: item.id,
                    label: item.name,
                    group: 'Food',
                    hint: `${formatQty(item.currentStock)} ${item.baseUnit}`,
                  })),
                ...ingredients
                  .filter((i) => i.itemType === 'PACKAGING')
                  .map((item) => ({
                    value: item.id,
                    label: item.name,
                    group: 'Packaging',
                    hint: `${formatQty(item.currentStock)} ${item.baseUnit}`,
                  })),
              ]}
              onChange={(newId) => {
                setSelectedStockItemId(newId)
                const found = ingredients.find((i) => i.id === newId)
                if (found) {
                  const unit = defaultPurchaseUnit(found)
                  setPurchaseUnit(unit)
                  if (stockModalMode === 'PURCHASE') {
                    const recBase = getRecommendedRestockBaseQty(found)
                    setPurchaseQty(fromBaseUnit(recBase, unit, found.baseUnit))
                  }
                  if (found.supplierName) setSellerMarket(found.supplierName)
                }
              }}
            />
          </Field>

          {selectedStockItem && (
            <div className="rounded-lg bg-[var(--inv-surface-2)] px-3.5 py-2.5 text-sm space-y-2">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[var(--inv-text-3)]">On hand now</span>
                <span className="flex items-center gap-2">
                  <b className="font-semibold text-[var(--inv-text)]">
                    {formatQty(selectedStockItem.currentStock)} {selectedStockItem.baseUnit}
                  </b>
                  <StockStatusBadge status={selectedStockItem.status} />
                </span>
              </div>
              {stockModalMode === 'PURCHASE' && (
                <div className="flex items-center justify-between gap-3 border-t border-[var(--inv-border)] pt-2 text-[13px]">
                  <span className="text-[var(--inv-text-3)]">Standard full stock</span>
                  <span className="text-[var(--inv-text-2)]">
                    <b className="font-semibold text-[var(--inv-text)]">
                      {formatQty(getStandardFullStock(selectedStockItem))} {selectedStockItem.baseUnit}
                    </b>
                    {selectedStockItem.baseUnit === 'g' && getStandardFullStock(selectedStockItem) >= 1000 && (
                      <span className="text-[var(--inv-text-3)]">
                        {' '}({formatQty(getStandardFullStock(selectedStockItem) / 1000)} kg)
                      </span>
                    )}
                    {selectedStockItem.currentStock < getStandardFullStock(selectedStockItem) && (
                      <span className="text-[var(--inv-text-3)]">
                        {' '}· needs {formatQty(Math.round((getStandardFullStock(selectedStockItem) - selectedStockItem.currentStock) * 1000) / 1000)} {selectedStockItem.baseUnit}
                      </span>
                    )}
                  </span>
                </div>
              )}
            </div>
          )}

          {stockModalMode === 'PURCHASE' ? (
            <>
              {selectedStockItem && quickRestockPresets.length > 0 && (
                <div className="inv-field">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inv-label">Quick restock</span>
                    <span className="text-[12px] text-[var(--inv-text-3)]">
                      Click to set quantity
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick restock presets">
                    {quickRestockPresets.map((preset) => {
                      const isSelected =
                        purchaseUnit === preset.unit &&
                        purchaseQty !== '' &&
                        Math.abs(Number(purchaseQty) - preset.unitQty) < 0.0001
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          className="inv-chip"
                          aria-pressed={isSelected}
                          title={preset.hint}
                          onClick={() => {
                            setPurchaseUnit(preset.unit)
                            setPurchaseQty(preset.unitQty)
                            setStockErrors((prev) => ({ ...prev, purchaseQty: '', purchaseUnit: '' }))
                          }}
                        >
                          <span>{preset.label}</span>
                          <span className="font-semibold">
                            {formatQty(preset.unitQty)} {preset.unit}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              <div className="inv-grid-2">
                <Field label="Quantity bought" htmlFor="stk-purchaseQty" required error={stockErrors.purchaseQty}>
                  <input
                    {...fieldAria('stk-purchaseQty', stockErrors.purchaseQty)}
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    className="inv-input"
                    placeholder="e.g. 5"
                    value={purchaseQty}
                    onChange={(e) => setPurchaseQty(e.target.value === '' ? '' : Number(e.target.value))}
                  />
                </Field>
                <Field label="Unit" htmlFor="stk-purchaseUnit" required error={stockErrors.purchaseUnit}>
                  <select
                    {...fieldAria('stk-purchaseUnit', stockErrors.purchaseUnit)}
                    className="inv-select"
                    value={purchaseUnit}
                    onChange={(e) => {
                      const nextUnit = e.target.value
                      if (
                        selectedStockItem &&
                        purchaseQty !== '' &&
                        Number(purchaseQty) > 0 &&
                        !doUnitsMismatch(purchaseUnit, selectedStockItem.baseUnit) &&
                        !doUnitsMismatch(nextUnit, selectedStockItem.baseUnit)
                      ) {
                        const baseVal = toBaseUnit(Number(purchaseQty), purchaseUnit, selectedStockItem.baseUnit)
                        setPurchaseQty(fromBaseUnit(baseVal, nextUnit, selectedStockItem.baseUnit))
                      }
                      setPurchaseUnit(nextUnit)
                    }}
                  >
                    {selectedStockItem && !PURCHASE_UNITS.some((u) => u.value === selectedStockItem.baseUnit) && (
                      <option value={selectedStockItem.baseUnit}>{selectedStockItem.baseUnit}</option>
                    )}
                    {PURCHASE_UNITS.map((u) => (
                      <option key={u.value} value={u.value}>
                        {u.label}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>

              {selectedStockItem && purchaseDelta > 0 && (
                <Notice tone={unitsMismatch ? 'warning' : 'success'}>
                  {unitsConvert ? (
                    <>
                      {formatQty(Number(purchaseQty))} {purchaseUnit} = <b>{formatQty(purchaseDelta)} {selectedStockItem.baseUnit}</b>.
                      New balance: <b>{formatQty(selectedStockItem.currentStock + purchaseDelta)} {selectedStockItem.baseUnit}</b>
                    </>
                  ) : unitsMismatch ? (
                    <>
                      This item is counted in <b>{selectedStockItem.baseUnit}</b>. {formatQty(purchaseDelta)} will be
                      added as {selectedStockItem.baseUnit}, so check the unit before saving.
                    </>
                  ) : (
                    <>
                      New balance: <b>{formatQty(selectedStockItem.currentStock + purchaseDelta)} {selectedStockItem.baseUnit}</b>
                    </>
                  )}
                </Notice>
              )}

              <div className="inv-grid-2">
                <Field label="Supplier or market" htmlFor="stk-seller" optional>
                  <input
                    id="stk-seller"
                    type="text"
                    className="inv-input"
                    placeholder="e.g. Navotas Fish Port"
                    value={sellerMarket}
                    onChange={(e) => setSellerMarket(e.target.value)}
                    list="seller-market-list"
                  />
                  <datalist id="seller-market-list">
                    <option value="Navotas Fish Port" />
                    <option value="Balintawak Central Wholesale Produce" />
                    <option value="Metro Pack & Green Disposables" />
                    <option value="Golden Dairy & Oil Trading" />
                    <option value="Local Wet Market" />
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.name} />
                    ))}
                  </datalist>
                </Field>
                {/* Not a picker. Stock arrives when it arrives: a restock is always recorded on
                    the day it is entered, so there is no past or future date to choose and no
                    way to misdate the stock ledger. */}
                <Field
                  label="Date received"
                  htmlFor="stk-purchaseDate"
                  hint="Set automatically — stock is always recorded on the day it is received."
                >
                  <div
                    id="stk-purchaseDate"
                    className="inv-static"
                    aria-describedby="stk-purchaseDate-hint"
                  >
                    <Icon name="history" className="inv-static-icon h-4 w-4" />
                    <span>Today, {todayLongForm()}</span>
                  </div>
                </Field>
              </div>
            </>
          ) : (
            <>
              <Field label="Reason" htmlFor="stk-reason" required>
                <select
                  id="stk-reason"
                  className="inv-select"
                  value={deductReason}
                  onChange={(e) => setDeductReason(e.target.value)}
                >
                  {DEDUCT_REASONS.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.value}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Quantity" htmlFor="stk-deductQty" required error={stockErrors.deductQty}>
                <div className="inv-input-group">
                  <input
                    {...fieldAria('stk-deductQty', stockErrors.deductQty)}
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    className="inv-input"
                    placeholder="0"
                    value={deductQty}
                    onChange={(e) => setDeductQty(e.target.value === '' ? '' : Number(e.target.value))}
                  />
                  <span className="inv-input-suffix">{selectedStockItem?.baseUnit ?? 'units'}</span>
                </div>
              </Field>
              {selectedStockItem && Number(deductQty) > 0 && Number(deductQty) <= selectedStockItem.currentStock && (
                <Notice tone={selectedStockItem.currentStock - Number(deductQty) <= selectedStockItem.minStockLevel ? 'warning' : 'info'}>
                  New balance:{' '}
                  <b>
                    {formatQty(selectedStockItem.currentStock - Number(deductQty))} {selectedStockItem.baseUnit}
                  </b>
                  {selectedStockItem.currentStock - Number(deductQty) <= selectedStockItem.minStockLevel &&
                    ' — this will put the item at or below its minimum level.'}
                </Notice>
              )}
            </>
          )}
        </div>
      </Modal>

      <InventoryConfirmModal
        isOpen={Boolean(deletingIngredientId)}
        title="Delete this item?"
        message={`${
          ingredients.find((i) => i.id === deletingIngredientId)?.name ?? 'This item'
        } will be removed from the catalog along with its stock history. Items used in a recipe can't be deleted until they're removed from it.`}
        confirmText="Delete item"
        isDestructive
        onConfirm={() => {
          if (deletingIngredientId) {
            onDeleteIngredient(deletingIngredientId)
            if (detailId === deletingIngredientId) setDetailId(null)
            setDeletingIngredientId(null)
          }
        }}
        onCancel={() => setDeletingIngredientId(null)}
      />
    </div>
  )
}

export default IngredientsTab
