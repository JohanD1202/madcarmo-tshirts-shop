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
const BASE_PATH = '/ninos'
const GENDER_SLUG = 'niños'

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
      title: selected[0].meta_title || `${selected[0].name} para Niños`,
      description: selected[0].meta_description || `Camisetas de ${selected[0].name} para niños en Madcarmo.`,
    }
  }

  return {
    title: 'Ropa para Niños',
    description: 'Camisetas resistentes y cómodas para niños, con diseños divertidos y de calidad. Encuentra el estilo perfecto en Madcarmo.',
  }
}

export default async function NinosPage({ searchParams }: PageProps) {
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
  // app/gorras/page.tsx): disponibilidad real para todas las variantes de
  // todos los productos listados (no solo la variante por defecto, porque
  // el hover permite cambiar de talla).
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
      <h1 className="text-4xl">Ropa para Niños</h1>
      <p className="text-gray-700 dark:text-gray-300 mt-2 max-w-2xl">
        Camisetas resistentes y cómodas, pensadas para el día a día de los más pequeños, con diseños divertidos y de calidad.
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
        listId={GA4_PRODUCT_LISTS.ninos.id}
        listName={GA4_PRODUCT_LISTS.ninos.name}
      />

      <Pagination
        totalPages={totalPages}
        currentPage={page}
        buildHref={(pageNumber) => `${BASE_PATH}${queryPrefix}page=${pageNumber}`}
      />
    </div>
  )
}
