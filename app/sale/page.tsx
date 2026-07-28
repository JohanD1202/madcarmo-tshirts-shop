import type { Metadata } from 'next'
import ProductCard from '@/components/ui/ProductCard'
import Pagination from '@/components/storefront/Pagination'
import { getSaleTshirtsPage } from '@/lib/services/tshirts_service'
import { getActivePromotionsForProducts } from '@/lib/services/promotions_service'

export const revalidate = 60

const PAGE_SIZE = 12
const BASE_PATH = '/sale'

export const metadata: Metadata = {
  title: 'Sale',
  description: 'Camisetas en promoción: descuentos por tiempo limitado en piezas seleccionadas de Madcarmo.',
}

type PageProps = {
  searchParams: Promise<{ page?: string }>
}

// El listado sale de las promociones vigentes (promotions + promotion_products),
// nunca de un flag manual en tshirt: getSaleTshirtsPage delega en
// getTshirtIdsOnSale(), que ya deduplica productos con promoción directa o
// heredada de su categoría — nunca aparece un producto dos veces.
export default async function SalePage({ searchParams }: PageProps) {
  const sp = await searchParams
  const page = Math.max(1, Number(sp.page) || 1)

  const { items: products, total } = await getSaleTshirtsPage({ page, pageSize: PAGE_SIZE })

  const promotionsByProduct = await getActivePromotionsForProducts(
    products.map((p) => ({ id: p.id, categoryId: p.category_id }))
  )

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <div className="max-w-7xl mx-auto px-6 sm:px-10 py-10">
      <h1 className="text-4xl">Sale</h1>
      <p className="text-gray-700 mt-2 max-w-2xl">
        Piezas seleccionadas con descuento por tiempo limitado. Aprovecha antes de que termine la promoción.
      </p>

      {products.length === 0 ? (
        <div className="text-gray-400 py-16 text-center">No hay promociones activas en este momento.</div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 pt-8">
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
        buildHref={(pageNumber) => `${BASE_PATH}?page=${pageNumber}`}
      />
    </div>
  )
}
