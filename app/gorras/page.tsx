import type { Metadata } from 'next'
import CapGrid from '@/components/storefront/CapGrid'
import { GA4_PRODUCT_LISTS } from '@/lib/analytics/ga4_product_list'
import CategoryFilterBar from '@/components/storefront/CategoryFilterBar'
import Pagination from '@/components/storefront/Pagination'
import { getSortedPublicCapsPage } from '@/lib/services/caps_service'
import { getCapFilterData } from '@/lib/services/storefront_filters_service'
import { getVariantAvailability } from '@/lib/services/stock_availability_service'
import { getActivePromotionsForCaps } from '@/lib/services/promotions_service'
import { toParamArray, buildQueryPrefix } from '@/lib/utils/search_params'

export const revalidate = 60

const PAGE_SIZE = 12
const BASE_PATH = '/gorras'

export const metadata: Metadata = {
  title: 'Gorras',
  description: 'Gorras Madcarmo: streetwear auténtico para completar tu look.',
}

type PageProps = {
  searchParams: Promise<{
    genero?: string | string[]
    categoria?: string | string[]
    tag?: string | string[]
    page?: string
  }>
}

// Catálogo público de Gorras: mismo patrón que app/hombre/page.tsx
// (CategoryFilterBar + CapGrid + Pagination), salvo que /gorras es una
// única página (no una ruta por género) — el género se resuelve acá como un
// filtro más, con el mismo nivel opcional que ya usa /buscar (ver
// getCapFilterData en storefront_filters_service.ts), en vez de un
// GENDER_SLUG fijo. Las promociones vigentes por gorra (targets cap_id +
// applies_to_all_caps) se resuelven aparte con getActivePromotionsForCaps y
// se pasan a CapGrid; getSortedPublicCapsPage sigue sin fase de "ranking"
// por promoción (a diferencia de getSortedPublicTshirtsPage) — el orden es
// el display_order del admin.
export default async function GorrasPage({ searchParams }: PageProps) {
  const sp = await searchParams
  const page = Math.max(1, Number(sp.page) || 1)
  const generoSlugs = toParamArray(sp.genero)
  const categoriaSlugs = toParamArray(sp.categoria)
  const tagSlugs = toParamArray(sp.tag)

  const { categories, tags, tagsByCategorySlug, genders, categoriesByGenderSlug, tagsByCategorySlugByGenderSlug } =
    await getCapFilterData()

  const selectedGenders = genders.filter((g) => generoSlugs.includes(g.slug))
  const selectedCategories = categories.filter((c) => categoriaSlugs.includes(c.slug))
  const selectedTags = tags.filter((t) => tagSlugs.includes(t.slug))

  const { items: caps, total } = await getSortedPublicCapsPage(
    {
      genderIds: selectedGenders.length ? selectedGenders.map((g) => g.id) : undefined,
      categoryIds: selectedCategories.length ? selectedCategories.map((c) => c.id) : undefined,
      tagIds: selectedTags.length ? selectedTags.map((t) => t.id) : undefined,
    },
    { page, pageSize: PAGE_SIZE }
  )

  // Corrección "límite de cantidad de gorras" (Fase 4A): el hover de
  // catálogo necesita disponibilidad real para topar su selector de
  // cantidad — mismo patrón que app/producto/[slug]/page.tsx /
  // app/gorras/[slug]/page.tsx, resuelto una sola vez para toda la página.
  const availabilityByVariantId = await getVariantAvailability(
    [],
    caps.map((cap) => cap.cap_variants[0]?.id).filter((id): id is string => Boolean(id))
  )

  const promotionsByCap = await getActivePromotionsForCaps(caps.map((cap) => cap.id))

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const queryPrefix = buildQueryPrefix([
    ...generoSlugs.map((slug): [string, string] => ['genero', slug]),
    ...categoriaSlugs.map((slug): [string, string] => ['categoria', slug]),
    ...tagSlugs.map((slug): [string, string] => ['tag', slug]),
  ])

  return (
    <div className="max-w-7xl mx-auto px-6 sm:px-10 py-10">
      <h1 className="text-4xl">Gorras</h1>
      <p className="text-gray-700 dark:text-gray-300 mt-2 max-w-2xl">
        Gorras Madcarmo: streetwear auténtico para completar tu look.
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

      <CapGrid
        caps={caps}
        emptyMessage="Todavía no hay gorras publicadas."
        availabilityByVariantId={availabilityByVariantId}
        promotionsByCap={promotionsByCap}
        listId={GA4_PRODUCT_LISTS.gorras.id}
        listName={GA4_PRODUCT_LISTS.gorras.name}
      />

      <Pagination
        totalPages={totalPages}
        currentPage={page}
        buildHref={(pageNumber) => `${BASE_PATH}${queryPrefix}page=${pageNumber}`}
      />
    </div>
  )
}
