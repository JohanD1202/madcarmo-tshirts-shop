import type { Metadata } from 'next'
import ProductCard from '@/components/ui/ProductCard'
import CategoryFilterBar from '@/components/storefront/CategoryFilterBar'
import Pagination from '@/components/storefront/Pagination'
import { getSortedPublicTshirtsPage } from '@/lib/services/tshirts_service'
import { getCategoriesForGender } from '@/lib/services/categories_service'
import { getGenderId } from '@/lib/services/genders_service'
import { getTagsForGender, getTagsByCategoryForGender } from '@/lib/services/tags_service'
import type { Tag } from '@/types/database'

export const revalidate = 60

const PAGE_SIZE = 12
const BASE_PATH = '/hombre'
const GENDER_SLUG = 'hombre'

type PageProps = {
  searchParams: Promise<{ categoria?: string | string[]; tag?: string | string[]; page?: string }>
}

function toArray(value: string | string[] | undefined): string[] {
  if (Array.isArray(value)) return value
  return value ? [value] : []
}

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const sp = await searchParams
  const categoriaSlugs = toArray(sp.categoria)
  const categories = await getCategoriesForGender(GENDER_SLUG)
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
  const categoriaSlugs = toArray(sp.categoria)
  const tagSlugs = toArray(sp.tag)

  const [categories, genderId, tags, tagsByCategoryId] = await Promise.all([
    getCategoriesForGender(GENDER_SLUG),
    getGenderId(GENDER_SLUG),
    getTagsForGender(GENDER_SLUG),
    getTagsByCategoryForGender(GENDER_SLUG),
  ])
  const selectedCategories = categories.filter((c) => categoriaSlugs.includes(c.slug))
  const selectedTags = tags.filter((t) => tagSlugs.includes(t.slug))
  const tagsByCategorySlug: Record<string, Tag[]> = {}
  for (const category of categories) {
    tagsByCategorySlug[category.slug] = tagsByCategoryId.get(category.id) ?? []
  }

  const { items: products, total, promotionsByProduct } = await getSortedPublicTshirtsPage(
    {
      genderIds: [genderId],
      categoryIds: selectedCategories.length ? selectedCategories.map((c) => c.id) : undefined,
      tagIds: selectedTags.length ? selectedTags.map((t) => t.id) : undefined,
    },
    { page, pageSize: PAGE_SIZE }
  )

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const queryParts = [
    ...categoriaSlugs.map((slug) => `categoria=${slug}`),
    ...tagSlugs.map((slug) => `tag=${slug}`),
  ]
  const queryPrefix = queryParts.length ? `?${queryParts.join('&')}&` : '?'

  return (
    <div className="max-w-7xl mx-auto px-6 sm:px-10 py-10">
      <h1 className="text-4xl">Ropa para Hombre</h1>
      <p className="text-gray-700 mt-2 max-w-2xl">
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

      {products.length === 0 ? (
        <div className="text-gray-400 py-16 text-center">No hay camisetas disponibles en esta colección todavía.</div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 pt-5">
          {products.map((product, index) => (
            <ProductCard
              key={product.id}
              id={product.id}
              slug={product.slug}
              name={product.name}
              image={product.image[0]?.url ?? '/images/banner3.png'}
              price={product.price}
              variants={product.tshirt_variants ?? []}
              promotions={promotionsByProduct.get(product.id) ?? []}
              preload={index < 4}
            />
          ))}
        </div>
      )}

      <Pagination
        totalPages={totalPages}
        currentPage={page}
        buildHref={(pageNumber) => `${BASE_PATH}${queryPrefix}page=${pageNumber}`}
      />
    </div>
  )
}
