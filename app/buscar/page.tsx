import type { Metadata } from 'next'
import ProductGrid from '@/components/storefront/ProductGrid'
import { GA4_PRODUCT_LISTS } from '@/lib/analytics/ga4_product_list'
import CategoryFilterBar from '@/components/storefront/CategoryFilterBar'
import Pagination from '@/components/storefront/Pagination'
import { getSortedPublicTshirtsPage } from '@/lib/services/tshirts_service'
import { getAllGendersFilterData } from '@/lib/services/storefront_filters_service'
import { getCategories } from '@/lib/services/categories_service'
import { getTags } from '@/lib/services/tags_service'
import { getVariantAvailability } from '@/lib/services/stock_availability_service'
import { toParamArray, buildQueryPrefix } from '@/lib/utils/search_params'

export const revalidate = 60

const PAGE_SIZE = 12
const BASE_PATH = '/buscar'

type PageProps = {
  searchParams: Promise<{
    q?: string
    genero?: string | string[]
    categoria?: string | string[]
    tag?: string | string[]
    page?: string
  }>
}

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const sp = await searchParams
  const q = (sp.q ?? '').trim()

  return {
    title: q ? `Resultados para "${q}"` : 'Buscar',
    description: q ? `Camisetas relacionadas con "${q}" en Madcarmo.` : 'Busca camisetas en Madcarmo.',
  }
}

// Página de resultados de búsqueda: reutiliza exactamente la misma
// arquitectura de las páginas de género (getSortedPublicTshirtsPage,
// CategoryFilterBar, ProductGrid, Pagination), solo que sin género fijo por
// ruta — `genero` pasa a ser un filtro más, resuelto vía
// getAllGendersFilterData (categorías/etiquetas precargadas para los 4
// géneros, igual que CategoryFilterBar ya hacía para uno solo).
export default async function BuscarPage({ searchParams }: PageProps) {
  const sp = await searchParams
  const q = (sp.q ?? '').trim()
  const page = Math.max(1, Number(sp.page) || 1)
  const generoSlugs = toParamArray(sp.genero)
  const categoriaSlugs = toParamArray(sp.categoria)
  const tagSlugs = toParamArray(sp.tag)

  const [{ genders, categoriesByGenderSlug, tagsByCategorySlugByGenderSlug }, allCategories, allTags] =
    await Promise.all([getAllGendersFilterData(), getCategories(), getTags()])

  // Los ids para filtrar se resuelven contra el catálogo completo de
  // categorías/etiquetas (no el recorte por género) para que un link
  // compartido con ?categoria=x funcione aunque no incluya ?genero= — el
  // AND con visibilidad pública ya lo aplica getSortedPublicTshirtsPage.
  const selectedGenderIds = genders.filter((g) => generoSlugs.includes(g.slug)).map((g) => g.id)
  const selectedCategoryIds = allCategories.filter((c) => categoriaSlugs.includes(c.slug)).map((c) => c.id)
  const selectedTagIds = allTags.filter((t) => tagSlugs.includes(t.slug)).map((t) => t.id)

  const { items: products, total, promotionsByProduct } = q
    ? await getSortedPublicTshirtsPage(
        {
          search: q,
          genderIds: selectedGenderIds.length ? selectedGenderIds : undefined,
          categoryIds: selectedCategoryIds.length ? selectedCategoryIds : undefined,
          tagIds: selectedTagIds.length ? selectedTagIds : undefined,
        },
        { page, pageSize: PAGE_SIZE }
      )
    : { items: [], total: 0, promotionsByProduct: new Map() }

  // Corrección "límite de cantidad de camisetas" (mismo patrón que
  // app/gorras/page.tsx): disponibilidad real para todas las variantes de
  // todos los productos listados (no solo la variante por defecto, porque
  // el hover permite cambiar de talla).
  const availabilityByVariantId = await getVariantAvailability(
    products.flatMap((product) => product.tshirt_variants?.map((v) => v.id) ?? [])
  )

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const queryPrefix = buildQueryPrefix([
    ['q', q],
    ...generoSlugs.map((slug): [string, string] => ['genero', slug]),
    ...categoriaSlugs.map((slug): [string, string] => ['categoria', slug]),
    ...tagSlugs.map((slug): [string, string] => ['tag', slug]),
  ])

  return (
    <div className="max-w-7xl mx-auto px-6 sm:px-10 py-10">
      <h1 className="text-4xl">{q ? `Resultados para "${q}"` : 'Buscar'}</h1>

      {!q ? (
        <p className="text-gray-500 dark:text-gray-400 mt-2">Escribe algo en el buscador para ver resultados.</p>
      ) : (
        <>
          <CategoryFilterBar
            basePath={BASE_PATH}
            categories={[]}
            selectedCategorySlugs={categoriaSlugs}
            tags={[]}
            tagsByCategorySlug={{}}
            selectedTagSlugs={tagSlugs}
            genders={genders}
            selectedGenderSlugs={generoSlugs}
            categoriesByGenderSlug={categoriesByGenderSlug}
            tagsByCategorySlugByGenderSlug={tagsByCategorySlugByGenderSlug}
            extraParams={{ q }}
          />

          <ProductGrid
            products={products}
            promotionsByProduct={promotionsByProduct}
            emptyMessage={`No encontramos camisetas para "${q}".`}
            availabilityByVariantId={availabilityByVariantId}
            listId={GA4_PRODUCT_LISTS.buscar.id}
            listName={GA4_PRODUCT_LISTS.buscar.name}
          />

          <Pagination
            totalPages={totalPages}
            currentPage={page}
            buildHref={(pageNumber) => `${BASE_PATH}${queryPrefix}page=${pageNumber}`}
          />
        </>
      )}
    </div>
  )
}
