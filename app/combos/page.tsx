import type { Metadata } from 'next'
import ComboGrid from '@/components/storefront/ComboGrid'
import { GA4_PRODUCT_LISTS } from '@/lib/analytics/ga4_product_list'
import CategoryFilterBar from '@/components/storefront/CategoryFilterBar'
import Pagination from '@/components/storefront/Pagination'
import { getSortedPublicCombosPage } from '@/lib/services/combos_service'
import { getActivePromotionsForCombos } from '@/lib/services/promotions_service'
import { getComboAvailability } from '@/lib/services/stock_availability_service'
import { getComboFilterData } from '@/lib/services/storefront_filters_service'
import { toParamArray, buildQueryPrefix } from '@/lib/utils/search_params'

export const revalidate = 60

const PAGE_SIZE = 12
const BASE_PATH = '/combos'

export const metadata: Metadata = {
  title: 'Combos',
  description: 'Combos Madcarmo: camisetas y gorras combinadas a un precio especial.',
}

type PageProps = {
  searchParams: Promise<{
    genero?: string | string[]
    categoria?: string | string[]
    tag?: string | string[]
    page?: string
  }>
}

// Catálogo público de Combos: mismo patrón exacto que app/gorras/page.tsx
// (CategoryFilterBar + Grid + Pagination) — ver ese archivo para el
// razonamiento completo. Combos solo puede recibir targeting directo de
// promociones (ver 20260830010000_combo_promotion_targets.sql), sin ranking
// por colección/etiqueta/género (getSortedPublicCombosPage no calcula nada
// adicional más allá del orden manual del admin), pero el PRECIO con
// promoción vigente SÍ se resuelve acá — mismo patrón que app/gorras/page.tsx
// con getActivePromotionsForCaps: getActivePromotionsForCombos en una sola
// consulta en lote para toda la página, nunca una por tarjeta.
export default async function CombosPage({ searchParams }: PageProps) {
  const sp = await searchParams
  const page = Math.max(1, Number(sp.page) || 1)
  const generoSlugs = toParamArray(sp.genero)
  const categoriaSlugs = toParamArray(sp.categoria)
  const tagSlugs = toParamArray(sp.tag)

  const { categories, tags, tagsByCategorySlug, genders, categoriesByGenderSlug, tagsByCategorySlugByGenderSlug } =
    await getComboFilterData()

  const selectedGenders = genders.filter((g) => generoSlugs.includes(g.slug))
  const selectedCategories = categories.filter((c) => categoriaSlugs.includes(c.slug))
  const selectedTags = tags.filter((t) => tagSlugs.includes(t.slug))

  const { items: combos, total } = await getSortedPublicCombosPage(
    {
      genderIds: selectedGenders.length ? selectedGenders.map((g) => g.id) : undefined,
      categoryIds: selectedCategories.length ? selectedCategories.map((c) => c.id) : undefined,
      tagIds: selectedTags.length ? selectedTags.map((t) => t.id) : undefined,
    },
    { page, pageSize: PAGE_SIZE }
  )

  // Disponibilidad dinámica de TODOS los combos de esta página, en UNA sola
  // consulta en lote (ver get_combo_availability / getComboAvailability en
  // stock_availability_service.ts) — nunca una consulta por tarjeta (ver
  // ComboGrid.tsx -> ComboCard.tsx). Misma fuente de verdad que ya usa
  // app/combos/[slug]/page.tsx para el detalle.
  const [availabilityByCombo, promotionsByCombo] = await Promise.all([
    getComboAvailability(combos.map((combo) => combo.id)),
    getActivePromotionsForCombos(combos.map((combo) => combo.id)),
  ])

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const queryPrefix = buildQueryPrefix([
    ...generoSlugs.map((slug): [string, string] => ['genero', slug]),
    ...categoriaSlugs.map((slug): [string, string] => ['categoria', slug]),
    ...tagSlugs.map((slug): [string, string] => ['tag', slug]),
  ])

  return (
    <div className="max-w-7xl mx-auto px-6 sm:px-10 py-10">
      <h1 className="text-4xl">Combos</h1>
      <p className="text-gray-700 dark:text-gray-300 mt-2 max-w-2xl">
        Camisetas y gorras Madcarmo combinadas a un precio especial.
      </p>

      <CategoryFilterBar
        basePath={BASE_PATH}
        categories={categories}
        selectedCategorySlugs={categoriaSlugs}
        tags={tags}
        tagsByCategorySlug={tagsByCategorySlug}
        selectedTagSlugs={tagSlugs}
        genders={genders}
        selectedGenderSlugs={generoSlugs}
        categoriesByGenderSlug={categoriesByGenderSlug}
        tagsByCategorySlugByGenderSlug={tagsByCategorySlugByGenderSlug}
      />

      <ComboGrid
        combos={combos}
        emptyMessage="Todavía no hay combos publicados."
        availabilityByCombo={availabilityByCombo}
        promotionsByCombo={promotionsByCombo}
        listId={GA4_PRODUCT_LISTS.combos.id}
        listName={GA4_PRODUCT_LISTS.combos.name}
      />

      <Pagination
        totalPages={totalPages}
        currentPage={page}
        buildHref={(pageNumber) => `${BASE_PATH}${queryPrefix}page=${pageNumber}`}
      />
    </div>
  )
}
