'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Search } from 'lucide-react'
import ChipMultiSelect from '@/components/ui/ChipMultiSelect'
import type { Category, Gender, Tag } from '@/types/database'
import type { ComboVisibilityFilter } from '@/lib/infrastructure/datasources/combos_datasource'

type AdminCombosFilterFormProps = {
  categories: Category[]
  genders: Gender[]
  tags: Tag[]
  tagCategoryIds: Record<string, string[]>
  initialQuery: string
  initialCategoryIds: string[]
  initialGenderIds: string[]
  initialTagIds: string[]
  initialVisibility: ComboVisibilityFilter
}

// Mismo componente que AdminTshirtsFilterForm (ver ese componente para el
// razonamiento completo), reducido: sin filtro "Sale" (Combos no participa
// del listado de promociones agregado, solo de targeting directo — ver
// 20260830010000_combo_promotion_targets.sql).
export default function AdminCombosFilterForm({
  categories,
  genders,
  tags,
  tagCategoryIds,
  initialQuery,
  initialCategoryIds,
  initialGenderIds,
  initialTagIds,
  initialVisibility,
}: AdminCombosFilterFormProps) {
  const router = useRouter()
  const [q, setQ] = useState(initialQuery)
  const [categoryIds, setCategoryIds] = useState<string[]>(initialCategoryIds)
  const [genderIds, setGenderIds] = useState<string[]>(initialGenderIds)
  const [tagIds, setTagIds] = useState<string[]>(initialTagIds)
  const [visibility, setVisibility] = useState<ComboVisibilityFilter>(initialVisibility)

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
    categoryIds.forEach((id) => params.append('category', id))
    genderIds.forEach((id) => params.append('gender', id))
    tagIds.forEach((id) => params.append('tag', id))
    if (visibility !== 'all') params.set('visibility', visibility)

    router.push(`/admin/combos?${params.toString()}`)
  }

  return (
    <form onSubmit={handleSubmit} className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-4 mb-6 flex flex-col gap-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <input
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar por nombre o referencia (COMBO-MDC-0001)..."
          className="border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 dark:placeholder-gray-500 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black"
        />
        <select
          value={visibility}
          onChange={(e) => setVisibility(e.target.value as ComboVisibilityFilter)}
          className="border dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-900 dark:text-gray-100"
        >
          <option value="all">Visibles y ocultos</option>
          <option value="visible">Solo visibles</option>
          <option value="hidden">Solo ocultos</option>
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

      <div className="flex items-center justify-end">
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
