'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Search } from 'lucide-react'
import ChipMultiSelect from '@/components/ui/ChipMultiSelect'
import type { Category, Gender, Tag } from '@/types/database'

type CategoryFilterBarProps = {
  basePath: string
  categories: Category[]
  selectedCategorySlugs: string[]
  tags: Tag[]
  // Tags de cada categoría (por slug), para acotar los chips de etiqueta a
  // las categorías seleccionadas — ver comentario más abajo.
  tagsByCategorySlug: Record<string, Tag[]>
  selectedTagSlugs: string[]
  // Nivel opcional de género, por ENCIMA de colección — solo lo usa /buscar,
  // que (a diferencia de /hombre, /mujer, /ninos, /unisex) no tiene un
  // género fijo por ruta. Cuando `genders` no se pasa, este componente se
  // comporta exactamente igual que antes de agregar este nivel (usa
  // `categories`/`tagsByCategorySlug` tal cual).
  genders?: Gender[]
  selectedGenderSlugs?: string[]
  categoriesByGenderSlug?: Record<string, Category[]>
  tagsByCategorySlugByGenderSlug?: Record<string, Record<string, Tag[]>>
  // Parámetros a preservar en la URL al filtrar, además de los propios de
  // este componente (genero/categoria/tag) — ej. `q` en /buscar.
  extraParams?: Record<string, string>
}

function dedupeByDisplayOrder<T extends { id: string; display_order: number }>(lists: T[][]): T[] {
  const byId = new Map<string, T>()
  for (const list of lists) {
    for (const item of list) byId.set(item.id, item)
  }
  return Array.from(byId.values()).sort((a, b) => a.display_order - b.display_order)
}

// Filtro de género (opcional, selección única) + categoría (selección
// única) + etiqueta (multi-select): el estado local se aplica recién al
// pulsar "Filtrar" (navega con router.push repitiendo ?genero=/?categoria=/
// ?tag= por cada valor elegido, aunque género y categoría nunca sean más de
// uno).
export default function CategoryFilterBar({
  basePath,
  categories,
  selectedCategorySlugs,
  tags,
  tagsByCategorySlug,
  selectedTagSlugs,
  genders,
  selectedGenderSlugs = [],
  categoriesByGenderSlug,
  tagsByCategorySlugByGenderSlug,
  extraParams = {},
}: CategoryFilterBarProps) {
  const router = useRouter()
  const hasGenderLevel = Boolean(genders && genders.length > 0)

  const [selectedGenders, setSelectedGenders] = useState<string[]>(selectedGenderSlugs)
  const [selectedCategories, setSelectedCategories] = useState<string[]>(selectedCategorySlugs)
  const [selectedTags, setSelectedTags] = useState<string[]>(selectedTagSlugs)

  if (hasGenderLevel ? genders!.length === 0 : categories.length === 0 && tags.length === 0) return null

  function categoriesForGenders(genderSlugs: string[]): Category[] {
    if (genderSlugs.length === 0) return []
    return dedupeByDisplayOrder(genderSlugs.map((slug) => categoriesByGenderSlug?.[slug] ?? []))
  }

  // Fusiona los mapas categoría->etiquetas de cada género seleccionado (en la
  // práctica, a lo sumo uno: género es selección única) en un único mapa,
  // con la misma forma que `tagsByCategorySlug` para el modo sin género.
  function tagsByCategorySlugForGenders(genderSlugs: string[]): Record<string, Tag[]> {
    if (genderSlugs.length === 0) return {}
    return genderSlugs.reduce<Record<string, Tag[]>>(
      (merged, slug) => ({ ...merged, ...(tagsByCategorySlugByGenderSlug?.[slug] ?? {}) }),
      {}
    )
  }

  // Categorías/etiquetas "efectivas": si hay nivel de género, dependen del
  // género elegido (misma regla que categoría -> etiqueta, un nivel más
  // arriba: sin género, ninguna categoría). Sin nivel de género, son las que
  // llegaron por props — comportamiento idéntico al de antes de este nivel.
  const visibleCategories = hasGenderLevel ? categoriesForGenders(selectedGenders) : categories
  const effectiveTagsByCategorySlug = hasGenderLevel ? tagsByCategorySlugForGenders(selectedGenders) : tagsByCategorySlug

  const visibleTags =
    selectedCategories.length === 0
      ? []
      : dedupeByDisplayOrder(selectedCategories.map((slug) => effectiveTagsByCategorySlug[slug] ?? []))

  // Al cambiar el género, cualquier categoría ya elegida que deje de existir
  // para el nuevo género se desmarca, y en cascada, sus etiquetas también.
  function handleGendersChange(newSelected: string[]) {
    setSelectedGenders(newSelected)

    const validCategorySlugs = new Set(categoriesForGenders(newSelected).map((c) => c.slug))
    const nextCategories = selectedCategories.filter((slug) => validCategorySlugs.has(slug))
    setSelectedCategories(nextCategories)

    const nextTagsByCategory = tagsByCategorySlugForGenders(newSelected)
    const validTagSlugs = new Set(
      dedupeByDisplayOrder(nextCategories.map((slug) => nextTagsByCategory[slug] ?? [])).map((tag) => tag.slug)
    )
    setSelectedTags((prev) => prev.filter((slug) => validTagSlugs.has(slug)))
  }

  // Al cambiar las categorías, cualquier etiqueta ya elegida que deje de
  // pertenecer al nuevo conjunto se desmarca automáticamente.
  function handleCategoriesChange(newSelected: string[]) {
    setSelectedCategories(newSelected)

    const validTagSlugs = new Set(
      dedupeByDisplayOrder(newSelected.map((slug) => effectiveTagsByCategorySlug[slug] ?? [])).map((tag) => tag.slug)
    )
    setSelectedTags((prev) => prev.filter((slug) => validTagSlugs.has(slug)))
  }

  function handleFilter() {
    const params = new URLSearchParams()
    Object.entries(extraParams).forEach(([key, value]) => {
      if (value) params.set(key, value)
    })
    selectedGenders.forEach((slug) => params.append('genero', slug))
    selectedCategories.forEach((slug) => params.append('categoria', slug))
    selectedTags.forEach((slug) => params.append('tag', slug))
    router.push(params.toString() ? `${basePath}?${params.toString()}` : basePath)
  }

  return (
    <div className="flex flex-col gap-3 py-4">
      {hasGenderLevel && (
        <ChipMultiSelect
          options={genders!.map((gender) => ({ id: gender.slug, label: gender.name }))}
          selectedIds={selectedGenders}
          onChange={handleGendersChange}
          singleSelect
        />
      )}

      {visibleCategories.length > 0 && (
        <ChipMultiSelect
          options={visibleCategories.map((category) => ({ id: category.slug, label: category.name }))}
          selectedIds={selectedCategories}
          onChange={handleCategoriesChange}
          singleSelect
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
