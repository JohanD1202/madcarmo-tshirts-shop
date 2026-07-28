import type { Metadata } from 'next'
import ProductCard from '@/components/ui/ProductCard'
import CategoryFilterBar from '@/components/storefront/CategoryFilterBar'
import Pagination from '@/components/storefront/Pagination'
import { getPublicTshirtsPage } from '@/lib/services/tshirts_service'
import { getActivePromotionsForProducts } from '@/lib/services/promotions_service'
import { getCategories } from '@/lib/services/categories_service'

export const revalidate = 60

const PAGE_SIZE = 12
const BASE_PATH = '/unisex'

type PageProps = {
  searchParams: Promise<{ categoria?: string; page?: string }>
}

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const sp = await searchParams
  const categories = await getCategories()
  const selected = sp.categoria ? categories.find((c) => c.slug === sp.categoria && c.active) : undefined

  if (selected) {
    return {
      title: selected.meta_title || `${selected.name} Unisex`,
      description: selected.meta_description || `Camisetas de ${selected.name} unisex en Madcarmo.`,
    }
  }

  return {
    title: 'Ropa Unisex',
    description: 'Camisetas oversized unisex, con diseños pensados para cualquier estilo. Encuentra tu talla y tu estampado en Madcarmo.',
  }
}

export default async function UnisexPage({ searchParams }: PageProps) {
  const sp = await searchParams
  const page = Math.max(1, Number(sp.page) || 1)

  const categories = (await getCategories()).filter((c) => c.active)
  const selected = sp.categoria ? categories.find((c) => c.slug === sp.categoria) : undefined

  const { items: products, total } = await getPublicTshirtsPage(
    { gender: 'unisex', categoryId: selected?.id },
    { page, pageSize: PAGE_SIZE }
  )

  const promotionsByProduct = await getActivePromotionsForProducts(
    products.map((p) => ({ id: p.id, categoryId: p.category_id }))
  )

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const queryPrefix = selected ? `?categoria=${selected.slug}&` : '?'

  return (
    <div className="max-w-7xl mx-auto px-6 sm:px-10 py-10">
      <h1 className="text-4xl">Ropa Unisex</h1>
      <p className="text-gray-700 mt-2 max-w-2xl">
        Diseños pensados para cualquier estilo, sin distinción de género: cortes oversized y estampados únicos para todos.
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
