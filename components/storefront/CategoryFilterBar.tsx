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
  // Tags de cada categoría (por slug), para acotar los chips de etiqueta a
  // las categorías seleccionadas — ver comentario más abajo.
  tagsByCategorySlug: Record<string, Tag[]>
  selectedTagSlugs: string[]
}

function dedupeTagsByOrder(tagLists: Tag[][]): Tag[] {
  const byId = new Map<string, Tag>()
  for (const list of tagLists) {
    for (const tag of list) byId.set(tag.id, tag)
  }
  return Array.from(byId.values()).sort((a, b) => a.display_order - b.display_order)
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
  tagsByCategorySlug,
  selectedTagSlugs,
}: CategoryFilterBarProps) {
  const router = useRouter()
  const [selectedCategories, setSelectedCategories] = useState<string[]>(selectedCategorySlugs)
  const [selectedTags, setSelectedTags] = useState<string[]>(selectedTagSlugs)

  if (categories.length === 0 && tags.length === 0) return null

  // Sin categoría seleccionada: ninguna etiqueta. Con una o más
  // seleccionadas: solo las etiquetas que pertenecen a esas categorías (ver
  // getTagsByCategoryForGender en tags_service.ts) — así no se puede
  // filtrar por una combinación categoría+etiqueta sin sentido.
  const visibleTags =
    selectedCategories.length === 0
      ? []
      : dedupeTagsByOrder(selectedCategories.map((slug) => tagsByCategorySlug[slug] ?? []))

  // Al cambiar las categorías, cualquier etiqueta ya elegida que deje de
  // pertenecer al nuevo conjunto se desmarca automáticamente.
  function handleCategoriesChange(newSelected: string[]) {
    setSelectedCategories(newSelected)

    const stillValidSlugs = new Set(
      newSelected.length === 0
        ? []
        : dedupeTagsByOrder(newSelected.map((slug) => tagsByCategorySlug[slug] ?? [])).map((tag) => tag.slug)
    )

    setSelectedTags((prev) => prev.filter((slug) => stillValidSlugs.has(slug)))
  }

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
          onChange={handleCategoriesChange}
        />
      )}

      {visibleTags.length > 0 && (
        <ChipMultiSelect
          options={visibleTags.map((tag) => ({ id: tag.slug, label: tag.name }))}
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
