import type { Metadata } from 'next'
import ProductGrid from '@/components/storefront/ProductGrid'
import { GA4_PRODUCT_LISTS } from '@/lib/analytics/ga4_product_list'
import CategoryFilterBar from '@/components/storefront/CategoryFilterBar'
import Pagination from '@/components/storefront/Pagination'
import { getSortedPublicTshirtsPage } from '@/lib/services/tshirts_service'
import { getGenderFilterData } from '@/lib/services/storefront_filters_service'
import { getGenderId } from '@/lib/services/genders_service'
import { getVariantAvailability } from '@/lib/services/stock_availability_service'
import { toParamArray, buildQueryPrefix } from '@/lib/utils/search_params'

export const revalidate = 60

const PAGE_SIZE = 12
const BASE_PATH = '/hombre'
const GENDER_SLUG = 'hombre'

type PageProps = {
  searchParams: Promise<{ categoria?: string | string[]; tag?: string | string[]; page?: string }>
}

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const sp = await searchParams
  const categoriaSlugs = toParamArray(sp.categoria)
  const { categories } = await getGenderFilterData(GENDER_SLUG)
  const selected = categories.filter((c) => categoriaSlugs.includes(c.slug))

  if (selected.length === 1) {
    return {
      title: selected[0].meta_title || `${selected[0].name} para Hombre`,
      description: selected[0].meta_description || `Camisetas de ${selected[0].name} para hombre en Madcarmo.`,
    }
  }

  return {
    title: 'Ropa para Hombre',
    description: 'Camisetas oversized para hombre: cortes modernos, diseños únicos y streetwear auténtico. Encuentra tu estilo en Madcarmo.',
  }
}

export default async function HombrePage({ searchParams }: PageProps) {
  const sp = await searchParams
  const page = Math.max(1, Number(sp.page) || 1)
  const categoriaSlugs = toParamArray(sp.categoria)
  const tagSlugs = toParamArray(sp.tag)

  const [{ categories, tags, tagsByCategorySlug }, genderId] = await Promise.all([
    getGenderFilterData(GENDER_SLUG),
    getGenderId(GENDER_SLUG),
  ])
  const selectedCategories = categories.filter((c) => categoriaSlugs.includes(c.slug))
  const selectedTags = tags.filter((t) => tagSlugs.includes(t.slug))

  const { items: products, total, promotionsByProduct } = await getSortedPublicTshirtsPage(
    {
      genderIds: [genderId],
      categoryIds: selectedCategories.length ? selectedCategories.map((c) => c.id) : undefined,
      tagIds: selectedTags.length ? selectedTags.map((t) => t.id) : undefined,
    },
    { page, pageSize: PAGE_SIZE }
  )

  // Corrección "límite de cantidad de camisetas" (mismo patrón que
  // app/gorras/page.tsx): el hover de catálogo necesita disponibilidad real
  // para topar su selector de cantidad — resuelta una sola vez para toda la
  // página, para todas las variantes de todos los productos listados (no
  // solo la variante por defecto de cada card, porque el hover permite
  // cambiar de talla).
  const availabilityByVariantId = await getVariantAvailability(
    products.flatMap((product) => product.tshirt_variants?.map((v) => v.id) ?? [])
  )

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const queryPrefix = buildQueryPrefix([
    ...categoriaSlugs.map((slug): [string, string] => ['categoria', slug]),
    ...tagSlugs.map((slug): [string, string] => ['tag', slug]),
  ])

  return (
    <div className="max-w-7xl mx-auto px-6 sm:px-10 py-10">
      <h1 className="text-4xl">Ropa para Hombre</h1>
      <p className="text-gray-700 dark:text-gray-300 mt-2 max-w-2xl">
        En esta temporada, se destaca por sus cortes modernos que garantizan un estilo auténtico en todo momento. Piezas únicas, donde la moda y el estilo son protagonistas.
      </p>

      <CategoryFilterBar
        basePath={BASE_PATH}
        categories={categories}
        selectedCategorySlugs={categoriaSlugs}
        tags={tags}
        tagsByCategorySlug={tagsByCategorySlug}
        selectedTagSlugs={tagSlugs}
      />

      <ProductGrid
        products={products}
        promotionsByProduct={promotionsByProduct}
        emptyMessage="No hay camisetas disponibles en esta colección todavía."
        availabilityByVariantId={availabilityByVariantId}
        listId={GA4_PRODUCT_LISTS.hombre.id}
        listName={GA4_PRODUCT_LISTS.hombre.name}
      />

      <Pagination
        totalPages={totalPages}
        currentPage={page}
        buildHref={(pageNumber) => `${BASE_PATH}${queryPrefix}page=${pageNumber}`}
      />
    </div>
  )
}
