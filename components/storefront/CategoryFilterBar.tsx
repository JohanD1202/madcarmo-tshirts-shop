'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Search } from 'lucide-react'
import ChipMultiSelect from '@/components/ui/ChipMultiSelect'
import type { Category } from '@/types/database'

type CategoryFilterBarProps = {
  basePath: string
  categories: Category[]
  selectedSlugs: string[]
}

// Filtro de categoría multi-select: el estado local se aplica recién al
// pulsar "Filtrar" (navega con router.push a la misma ruta con ?categoria=
// repetido por cada categoría elegida), a diferencia del antiguo pill de
// un solo clic que navegaba de inmediato — necesario porque selección
// múltiple no tiene un "click = aplicar" natural como el single-select.
export default function CategoryFilterBar({ basePath, categories, selectedSlugs }: CategoryFilterBarProps) {
  const router = useRouter()
  const [selected, setSelected] = useState<string[]>(selectedSlugs)

  if (categories.length === 0) return null

  function handleFilter() {
    const params = new URLSearchParams()
    selected.forEach((slug) => params.append('categoria', slug))
    router.push(params.toString() ? `${basePath}?${params.toString()}` : basePath)
  }

  return (
    <div className="flex flex-wrap items-center gap-3 py-4">
      <ChipMultiSelect
        options={categories.map((category) => ({ id: category.slug, label: category.name }))}
        selectedIds={selected}
        onChange={setSelected}
      />

      <button
        type="button"
        onClick={handleFilter}
        className="flex items-center gap-2 bg-black text-white rounded-full px-4 py-2 text-sm hover:bg-gray-800 transition shrink-0"
      >
        <Search size={16} />
        Filtrar
      </button>
    </div>
  )
}
