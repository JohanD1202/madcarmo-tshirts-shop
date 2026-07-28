import type { Metadata } from 'next'
import ProductCard from '@/components/ui/ProductCard'
import CategoryFilterBar from '@/components/storefront/CategoryFilterBar'
import Pagination from '@/components/storefront/Pagination'
import { getPublicTshirtsPage } from '@/lib/services/tshirts_service'
import { getActivePromotionsForProducts } from '@/lib/services/promotions_service'
import { getCategories } from '@/lib/services/categories_service'

export const revalidate = 60

const PAGE_SIZE = 12
const BASE_PATH = '/hombre'

type PageProps = {
  searchParams: Promise<{ categoria?: string; page?: string }>
}

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const sp = await searchParams
  const categories = await getCategories()
  const selected = sp.categoria ? categories.find((c) => c.slug === sp.categoria && c.active) : undefined

  if (selected) {
    return {
      title: selected.meta_title || `${selected.name} para Hombre`,
      description: selected.meta_description || `Camisetas de ${selected.name} para hombre en Madcarmo.`,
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

  const categories = (await getCategories()).filter((c) => c.active)
  const selected = sp.categoria ? categories.find((c) => c.slug === sp.categoria) : undefined

  const { items: products, total } = await getPublicTshirtsPage(
    { gender: 'hombre', categoryId: selected?.id },
    { page, pageSize: PAGE_SIZE }
  )

  const promotionsByProduct = await getActivePromotionsForProducts(
    products.map((p) => ({ id: p.id, categoryId: p.category_id }))
  )

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const queryPrefix = selected ? `?categoria=${selected.slug}&` : '?'

  return (
    <div className="max-w-7xl mx-auto px-6 sm:px-10 py-10">
      <h1 className="text-4xl">Ropa para Hombre</h1>
      <p className="text-gray-700 mt-2 max-w-2xl">
        En esta temporada, se destaca por sus cortes modernos que garantizan un estilo auténtico en todo momento. Piezas únicas, donde la moda y el estilo son protagonistas.
      </p>

      <CategoryFilterBar basePath={BASE_PATH} categories={categories} selectedSlug={selected?.slug} />

      {products.length === 0 ? (
        <div className="text-gray-400 py-16 text-center">No hay camisetas disponibles en esta categoría todavía.</div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 pt-5">
          {products.map((product) => (
            <ProductCard
              key={product.id}
              slug={product.slug}
              name={product.name}
              image={product.image[0]?.url ?? '/images/banner3.png'}
              price={product.price}
              variants={product.tshirt_variants ?? []}
              promotions={promotionsByProduct.get(product.id) ?? []}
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
