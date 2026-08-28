'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Search } from 'lucide-react'
import ChipMultiSelect from '@/components/ui/ChipMultiSelect'
import type { Category, Gender, Tag } from '@/types/database'
import type { TshirtVisibilityFilter, TshirtMadeToOrderFilter } from '@/lib/infrastructure/datasources/tshirts_datasource'

type AdminTshirtsFilterFormProps = {
  categories: Category[]
  genders: Gender[]
  tags: Tag[]
  // tag_id -> category_id[], usado para acotar los chips de etiqueta a las
  // categorías seleccionadas (unión si hay varias) — ver category_tags.
  tagCategoryIds: Record<string, string[]>
  initialQuery: string
  initialCategoryIds: string[]
  initialGenderIds: string[]
  initialTagIds: string[]
  initialVisibility: TshirtVisibilityFilter
  initialMadeToOrder: TshirtMadeToOrderFilter
  initialSale: boolean
}

export default function AdminTshirtsFilterForm({
  categories,
  genders,
  tags,
  tagCategoryIds,
  initialQuery,
  initialCategoryIds,
  initialGenderIds,
  initialTagIds,
  initialVisibility,
  initialMadeToOrder,
  initialSale,
}: AdminTshirtsFilterFormProps) {
  const router = useRouter()
  const [q, setQ] = useState(initialQuery)
  const [categoryIds, setCategoryIds] = useState<string[]>(initialCategoryIds)
  const [genderIds, setGenderIds] = useState<string[]>(initialGenderIds)
  const [tagIds, setTagIds] = useState<string[]>(initialTagIds)
  const [visibility, setVisibility] = useState<TshirtVisibilityFilter>(initialVisibility)
  const [madeToOrder, setMadeToOrder] = useState<TshirtMadeToOrderFilter>(initialMadeToOrder)
  const [sale, setSale] = useState(initialSale)

  // Sin categoría seleccionada: ninguna etiqueta. Con una seleccionada: solo
  // las que pertenecen (vía category_tags) a esa categoría — categorías es
  // selección única (ver ChipMultiSelect singleSelect más abajo).
  const visibleTags =
    categoryIds.length === 0
      ? []
      : tags.filter((tag) => (tagCategoryIds[tag.id] ?? []).some((categoryId) => categoryIds.includes(categoryId)))

  // Al cambiar la categoría, cualquier etiqueta ya elegida que deje de
  // pertenecer se desmarca automáticamente.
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
    categoryIds.forEach((id) => params.append('category', id))
    genderIds.forEach((id) => params.append('gender', id))
    tagIds.forEach((id) => params.append('tag', id))
    if (visibility !== 'all') params.set('visibility', visibility)
    if (madeToOrder !== 'all') params.set('made_to_order', madeToOrder)
    if (sale) params.set('sale', '1')

    router.push(`/admin/camisetas?${params.toString()}`)
  }

  return (
    <form onSubmit={handleSubmit} className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-4 mb-6 flex flex-col gap-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <input
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar por nombre o referencia (MDC-0001)..."
          className="border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 dark:placeholder-gray-500 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black"
        />
        <select
          value={visibility}
          onChange={(e) => setVisibility(e.target.value as TshirtVisibilityFilter)}
          className="border dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-900 dark:text-gray-100"
        >
          <option value="all">Visibles y ocultas</option>
          <option value="visible">Solo visibles</option>
          <option value="hidden">Solo ocultas</option>
        </select>
        <select
          value={madeToOrder}
          onChange={(e) => setMadeToOrder(e.target.value as TshirtMadeToOrderFilter)}
          className="border dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-900 dark:text-gray-100"
        >
          <option value="all">Bajo pedido: todos</option>
          <option value="yes">Solo bajo pedido</option>
          <option value="no">Solo no bajo pedido</option>
        </select>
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

      <div className="flex items-center justify-between flex-wrap gap-3">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={sale}
            onChange={(e) => setSale(e.target.checked)}
            className="rounded"
          />
          Solo en Sale
        </label>

        <button
          type="submit"
          className="flex items-center gap-2 bg-black text-white rounded-lg px-4 py-2 text-sm hover:bg-gray-800 transition"
        >
          <Search size={16} className="text-white" />
          Filtrar
        </button>
      </div>
    </form>
  )
}
