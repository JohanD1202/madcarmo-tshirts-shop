import type { Metadata } from 'next'
import ProductCard from '@/components/ui/ProductCard'
import Pagination from '@/components/storefront/Pagination'
import { getSaleTshirtsPage } from '@/lib/services/tshirts_service'
import { getVariantAvailability } from '@/lib/services/stock_availability_service'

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

  const { items: products, total, promotionsByProduct } = await getSaleTshirtsPage({ page, pageSize: PAGE_SIZE })

  // Corrección "límite de cantidad de camisetas" (mismo patrón que
  // app/gorras/page.tsx): disponibilidad real para todas las variantes de
  // todos los productos listados (no solo la variante por defecto, porque
  // el hover permite cambiar de talla).
  const availabilityByVariantId = await getVariantAvailability(
    products.flatMap((product) => product.tshirt_variants?.map((v) => v.id) ?? [])
  )

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <div className="max-w-7xl mx-auto px-6 sm:px-10 py-10">
      <h1 className="text-4xl">Sale</h1>
      <p className="text-gray-700 dark:text-gray-300 mt-2 max-w-2xl">
        Piezas seleccionadas con descuento por tiempo limitado. Aprovecha antes de que termine la promoción.
      </p>

      {products.length === 0 ? (
        <div className="text-gray-400 dark:text-gray-500 py-16 text-center">No hay promociones activas en este momento.</div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 pt-8">
          {products.map((product, index) => (
            <ProductCard
              key={product.id}
              id={product.id}
              slug={product.slug}
              name={product.name}
              reference={product.reference}
              image={product.image[0]?.url ?? '/images/placeholder-product.png'}
              secondaryImage={product.image[1]?.url ?? product.image[0]?.url ?? '/images/placeholder-product.png'}
              price={product.price}
              variants={product.tshirt_variants ?? []}
              promotions={promotionsByProduct.get(product.id) ?? []}
              preload={index < 4}
              availabilityByVariantId={availabilityByVariantId}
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
