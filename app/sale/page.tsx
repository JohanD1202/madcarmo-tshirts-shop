import type { Metadata } from 'next'
import ProductCard from '@/components/ui/ProductCard'
import CapGrid from '@/components/storefront/CapGrid'
import Pagination from '@/components/storefront/Pagination'
import { getSaleTshirtsPage } from '@/lib/services/tshirts_service'
import { getSaleCapsPage } from '@/lib/services/caps_service'
import { getActivePromotionsForCaps } from '@/lib/services/promotions_service'
import { getVariantAvailability } from '@/lib/services/stock_availability_service'

export const revalidate = 60

const PAGE_SIZE = 12
const BASE_PATH = '/sale'

export const metadata: Metadata = {
  title: 'Sale',
  description: 'Camisetas y gorras en promoción: descuentos por tiempo limitado en piezas seleccionadas de Madcarmo.',
}

type PageProps = {
  searchParams: Promise<{ page?: string }>
}

// El listado sale de las promociones vigentes (promotions + promotion_products),
// nunca de un flag manual: getSaleTshirtsPage -> getTshirtIdsOnSale() y
// getSaleCapsPage -> getCapIdsOnSale(), ambas deduplican targets directos /
// heredados y las banderas "aplicar a todas". Camisetas y gorras se paginan
// por separado (parámetro ?page= compartido) — una página de camisetas y su
// equivalente de gorras.
export default async function SalePage({ searchParams }: PageProps) {
  const sp = await searchParams
  const page = Math.max(1, Number(sp.page) || 1)

  const [tshirtPage, capPage] = await Promise.all([
    getSaleTshirtsPage({ page, pageSize: PAGE_SIZE }),
    getSaleCapsPage({ page, pageSize: PAGE_SIZE }),
  ])

  const { items: products, total: tshirtTotal, promotionsByProduct } = tshirtPage
  const { items: caps, total: capTotal } = capPage

  const [availabilityByVariantId, capAvailabilityByVariantId, promotionsByCap] = await Promise.all([
    getVariantAvailability(products.flatMap((product) => product.tshirt_variants?.map((v) => v.id) ?? [])),
    getVariantAvailability(
      [],
      caps.map((cap) => cap.cap_variants[0]?.id).filter((id): id is string => Boolean(id))
    ),
    getActivePromotionsForCaps(caps.map((cap) => cap.id)),
  ])

  const totalPages = Math.max(1, Math.ceil(Math.max(tshirtTotal, capTotal) / PAGE_SIZE))
  const nothing = products.length === 0 && caps.length === 0

  return (
    <div className="max-w-7xl mx-auto px-6 sm:px-10 py-10">
      <h1 className="text-4xl">Sale</h1>
      <p className="text-gray-700 dark:text-gray-300 mt-2 max-w-2xl">
        Piezas seleccionadas con descuento por tiempo limitado. Aprovecha antes de que termine la promoción.
      </p>

      {nothing ? (
        <div className="text-gray-400 dark:text-gray-500 py-16 text-center">No hay promociones activas en este momento.</div>
      ) : (
        <>
          {products.length > 0 && (
            <>
              <h2 className="text-2xl mt-10">Camisetas</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 pt-5">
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
            </>
          )}

          {caps.length > 0 && (
            <>
              <h2 className="text-2xl mt-10">Gorras</h2>
              <CapGrid
                caps={caps}
                emptyMessage=""
                availabilityByVariantId={capAvailabilityByVariantId}
                promotionsByCap={promotionsByCap}
              />
            </>
          )}
        </>
      )}

      {totalPages > 1 && (
        <Pagination
          totalPages={totalPages}
          currentPage={page}
          buildHref={(pageNumber) => `${BASE_PATH}?page=${pageNumber}`}
        />
      )}
    </div>
  )
}
