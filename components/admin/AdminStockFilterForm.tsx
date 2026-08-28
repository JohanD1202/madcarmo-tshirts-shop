'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Search } from 'lucide-react'
import {
  ADMIN_STOCK_AVAILABILITY_VALUES,
  ADMIN_STOCK_AVAILABILITY_LABELS,
  ADMIN_STOCK_PRODUCT_TYPE_VALUES,
  ADMIN_STOCK_PRODUCT_TYPE_LABELS,
  ADMIN_STOCK_MADE_TO_ORDER_VALUES,
  ADMIN_STOCK_MADE_TO_ORDER_LABELS,
} from '@/lib/constants/inventory_movements'
import ChipMultiSelect from '@/components/ui/ChipMultiSelect'
import type {
  AdminStockAvailabilityFilter,
  AdminStockProductTypeFilter,
  AdminStockMadeToOrderFilter,
  Category,
  Gender,
  Tag,
} from '@/types/database'

type AdminStockFilterFormProps = {
  categories: Category[]
  genders: Gender[]
  tags: Tag[]
  // tag_id -> category_id[], usado para acotar los chips de etiqueta a la
  // colección seleccionada — mismo criterio que AdminTshirtsFilterForm (ver
  // ese archivo para el razonamiento completo).
  tagCategoryIds: Record<string, string[]>
  initialQuery: string
  initialAvailability: AdminStockAvailabilityFilter
  initialProductType: AdminStockProductTypeFilter
  initialMadeToOrder: AdminStockMadeToOrderFilter
  initialOnlySale: boolean
  initialCategoryIds: string[]
  initialGenderIds: string[]
  initialTagIds: string[]
}

// Buscador + filtros de Admin -> Stock — antes solo texto + dos <select>
// (disponibilidad, tipo de producto), navegando por URL con debounce en
// cada tecleo. Ahora se agregan Género/Colección/Etiquetas (mismos chips,
// mismo componente ChipMultiSelect, mismo criterio de "etiquetas acotadas a
// la colección elegida") que ya usa AdminTshirtsFilterForm — con más
// filtros combinables a la vez, se adopta ese mismo patrón de envío
// explícito (botón "Filtrar") en vez de navegar en cada click, para que
// elegir varios chips seguidos no dispare una navegación por cada uno.
export default function AdminStockFilterForm({
  categories,
  genders,
  tags,
  tagCategoryIds,
  initialQuery,
  initialAvailability,
  initialProductType,
  initialMadeToOrder,
  initialOnlySale,
  initialCategoryIds,
  initialGenderIds,
  initialTagIds,
}: AdminStockFilterFormProps) {
  const router = useRouter()
  const [q, setQ] = useState(initialQuery)
  const [availability, setAvailability] = useState<AdminStockAvailabilityFilter>(initialAvailability)
  const [productType, setProductType] = useState<AdminStockProductTypeFilter>(initialProductType)
  const [madeToOrder, setMadeToOrder] = useState<AdminStockMadeToOrderFilter>(initialMadeToOrder)
  const [onlySale, setOnlySale] = useState(initialOnlySale)
  const [categoryIds, setCategoryIds] = useState<string[]>(initialCategoryIds)
  const [genderIds, setGenderIds] = useState<string[]>(initialGenderIds)
  const [tagIds, setTagIds] = useState<string[]>(initialTagIds)

  const visibleTags =
    categoryIds.length === 0
      ? []
      : tags.filter((tag) => (tagCategoryIds[tag.id] ?? []).some((categoryId) => categoryIds.includes(categoryId)))

  function handleCategoryIdsChange(newCategoryIds: string[]) {
    setCategoryIds(newCategoryIds)

    const stillValid = new Set(
      newCategoryIds.length === 0
        ? []
        : tags
            .filter((tag) => (tagCategoryIds[tag.id] ?? []).some((categoryId) => newCategoryIds.includes(categoryId)))
            .map((tag) => tag.id)
    )

    setTagIds((prev) => prev.filter((id) => stillValid.has(id)))
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()

    const params = new URLSearchParams()
    if (q) params.set('q', q)
    if (availability !== 'all') params.set('availability', availability)
    if (productType !== 'all') params.set('product_type', productType)
    if (madeToOrder !== 'all') params.set('made_to_order', madeToOrder)
    if (onlySale) params.set('sale', '1')
    categoryIds.forEach((id) => params.append('category', id))
    genderIds.forEach((id) => params.append('gender', id))
    tagIds.forEach((id) => params.append('tag', id))

    router.push(`/admin/stock?${params.toString()}`)
  }

  return (
    <form onSubmit={handleSubmit} className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-4 mb-6 flex flex-col gap-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative sm:col-span-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-gray-500" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar por nombre o referencia..."
            className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg pl-9 pr-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black"
          />
        </div>

        <select
          value={productType}
          onChange={(e) => setProductType(e.target.value as AdminStockProductTypeFilter)}
          className="border dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-900 dark:text-gray-100"
        >
          {ADMIN_STOCK_PRODUCT_TYPE_VALUES.map((value) => (
            <option key={value} value={value}>
              {ADMIN_STOCK_PRODUCT_TYPE_LABELS[value]}
            </option>
          ))}
        </select>

        <select
          value={availability}
          onChange={(e) => setAvailability(e.target.value as AdminStockAvailabilityFilter)}
          className="border dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-900 dark:text-gray-100"
        >
          {ADMIN_STOCK_AVAILABILITY_VALUES.map((value) => (
            <option key={value} value={value}>
              {ADMIN_STOCK_AVAILABILITY_LABELS[value]}
            </option>
          ))}
        </select>

        <select
          value={madeToOrder}
          onChange={(e) => setMadeToOrder(e.target.value as AdminStockMadeToOrderFilter)}
          className="border dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-900 dark:text-gray-100"
        >
          {ADMIN_STOCK_MADE_TO_ORDER_VALUES.map((value) => (
            <option key={value} value={value}>
              {ADMIN_STOCK_MADE_TO_ORDER_LABELS[value]}
            </option>
          ))}
        </select>

        <label className="flex items-center gap-2 text-sm sm:col-span-1">
          <input
            type="checkbox"
            checked={onlySale}
            onChange={(e) => setOnlySale(e.target.checked)}
            className="rounded"
          />
          Solo en Sale
        </label>
      </div>

      <div>
        <p className="text-sm font-medium mb-2">Género</p>
        <ChipMultiSelect
          options={genders.map((gender) => ({ id: gender.id, label: gender.name }))}
          selectedIds={genderIds}
          onChange={setGenderIds}
          singleSelect
        />
      </div>

      <div>
        <p className="text-sm font-medium mb-2">Colección</p>
        <ChipMultiSelect
          options={categories.map((category) => ({ id: category.id, label: category.name }))}
          selectedIds={categoryIds}
          onChange={handleCategoryIdsChange}
          singleSelect
        />
      </div>

      {visibleTags.length > 0 && (
        <div>
          <p className="text-sm font-medium mb-2">Etiquetas</p>
          <ChipMultiSelect
            options={visibleTags.map((tag) => ({ id: tag.id, label: tag.name }))}
            selectedIds={tagIds}
            onChange={setTagIds}
          />
        </div>
      )}

      <button
        type="submit"
        className="self-end flex items-center gap-2 bg-black text-white rounded-lg px-4 py-2 text-sm hover:bg-gray-800 transition"
      >
        <Search size={16} className="text-white" />
        Filtrar
      </button>
    </form>
  )
}
