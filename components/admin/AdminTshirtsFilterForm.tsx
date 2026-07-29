'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Search } from 'lucide-react'
import ChipMultiSelect from '@/components/ui/ChipMultiSelect'
import type { Category, Gender } from '@/types/database'
import type { TshirtVisibilityFilter } from '@/lib/infrastructure/datasources/tshirts_datasource'

type AdminTshirtsFilterFormProps = {
  categories: Category[]
  genders: Gender[]
  initialQuery: string
  initialCategoryIds: string[]
  initialGenderIds: string[]
  initialVisibility: TshirtVisibilityFilter
  initialSale: boolean
}

export default function AdminTshirtsFilterForm({
  categories,
  genders,
  initialQuery,
  initialCategoryIds,
  initialGenderIds,
  initialVisibility,
  initialSale,
}: AdminTshirtsFilterFormProps) {
  const router = useRouter()
  const [q, setQ] = useState(initialQuery)
  const [categoryIds, setCategoryIds] = useState<string[]>(initialCategoryIds)
  const [genderIds, setGenderIds] = useState<string[]>(initialGenderIds)
  const [visibility, setVisibility] = useState<TshirtVisibilityFilter>(initialVisibility)
  const [sale, setSale] = useState(initialSale)

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()

    const params = new URLSearchParams()
    if (q) params.set('q', q)
    categoryIds.forEach((id) => params.append('category', id))
    genderIds.forEach((id) => params.append('gender', id))
    if (visibility !== 'all') params.set('visibility', visibility)
    if (sale) params.set('sale', '1')

    router.push(`/admin/camisetas?${params.toString()}`)
  }

  return (
    <form onSubmit={handleSubmit} className="bg-white rounded-2xl border p-4 mb-6 flex flex-col gap-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <input
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar por nombre..."
          className="border rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black"
        />
        <select
          value={visibility}
          onChange={(e) => setVisibility(e.target.value as TshirtVisibilityFilter)}
          className="border rounded-lg px-3 py-2 text-sm bg-white"
        >
          <option value="all">Visibles y ocultas</option>
          <option value="visible">Solo visibles</option>
          <option value="hidden">Solo ocultas</option>
        </select>
      </div>

      <div>
        <p className="text-sm font-medium mb-2">Categorías</p>
        <ChipMultiSelect
          options={categories.map((category) => ({ id: category.id, label: category.name }))}
          selectedIds={categoryIds}
          onChange={setCategoryIds}
        />
      </div>

      <div>
        <p className="text-sm font-medium mb-2">Géneros</p>
        <ChipMultiSelect
          options={genders.map((gender) => ({ id: gender.id, label: gender.name }))}
          selectedIds={genderIds}
          onChange={setGenderIds}
        />
      </div>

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
