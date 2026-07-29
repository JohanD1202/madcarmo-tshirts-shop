'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Search } from 'lucide-react'
import ChipMultiSelect from '@/components/ui/ChipMultiSelect'
import type { Category, Tag } from '@/types/database'

type CategoryFilterBarProps = {
  basePath: string
  categories: Category[]
  selectedCategorySlugs: string[]
  tags: Tag[]
  selectedTagSlugs: string[]
}

// Filtro de categoría + etiqueta, ambos multi-select: el estado local se
// aplica recién al pulsar "Filtrar" (navega con router.push repitiendo
// ?categoria= y ?tag= por cada valor elegido), a diferencia del antiguo pill
// de un solo clic que navegaba de inmediato — necesario porque selección
// múltiple no tiene un "click = aplicar" natural como el single-select.
export default function CategoryFilterBar({
  basePath,
  categories,
  selectedCategorySlugs,
  tags,
  selectedTagSlugs,
}: CategoryFilterBarProps) {
  const router = useRouter()
  const [selectedCategories, setSelectedCategories] = useState<string[]>(selectedCategorySlugs)
  const [selectedTags, setSelectedTags] = useState<string[]>(selectedTagSlugs)

  if (categories.length === 0 && tags.length === 0) return null

  function handleFilter() {
    const params = new URLSearchParams()
    selectedCategories.forEach((slug) => params.append('categoria', slug))
    selectedTags.forEach((slug) => params.append('tag', slug))
    router.push(params.toString() ? `${basePath}?${params.toString()}` : basePath)
  }

  return (
    <div className="flex flex-col gap-3 py-4">
      {categories.length > 0 && (
        <ChipMultiSelect
          options={categories.map((category) => ({ id: category.slug, label: category.name }))}
          selectedIds={selectedCategories}
          onChange={setSelectedCategories}
        />
      )}

      {tags.length > 0 && (
        <ChipMultiSelect
          options={tags.map((tag) => ({ id: tag.slug, label: tag.name }))}
          selectedIds={selectedTags}
          onChange={setSelectedTags}
        />
      )}

      <button
        type="button"
        onClick={handleFilter}
        className="flex items-center gap-2 bg-black text-white rounded-full px-4 py-2 text-sm hover:bg-gray-800 transition shrink-0 self-start"
      >
        <Search size={16} />
        Filtrar
      </button>
    </div>
  )
}
