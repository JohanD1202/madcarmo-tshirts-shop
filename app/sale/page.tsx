import type { Metadata } from 'next'
import Link from 'next/link'
import ProductCard from '@/components/ui/ProductCard'
import CapGrid from '@/components/storefront/CapGrid'
import ComboGrid from '@/components/storefront/ComboGrid'
import Pagination from '@/components/storefront/Pagination'
import ProductListView from '@/components/analytics/ProductListView'
import { GA4_PRODUCT_LISTS, tshirtsToGa4ListItems } from '@/lib/analytics/ga4_product_list'
import { getSaleTshirtsPage, type SortedTshirtsPageResult } from '@/lib/services/tshirts_service'
import { getSaleCapsPage } from '@/lib/services/caps_service'
import { getSaleCombosPage } from '@/lib/services/combos_service'
import { getActivePromotionsForCaps, getActivePromotionsForCombos } from '@/lib/services/promotions_service'
import { getVariantAvailability, getComboAvailability } from '@/lib/services/stock_availability_service'
import type { CapsPageResult } from '@/lib/infrastructure/datasources/caps_datasource'
import type { CombosPageResult } from '@/lib/infrastructure/datasources/combos_datasource'
import type { Promotion } from '@/types/database'

export const revalidate = 60

const PAGE_SIZE = 12
const BASE_PATH = '/sale'

// Tope defensivo para el modo "filtrar por %": al filtrar por porcentaje se
// necesita el conjunto completo de la Sale en memoria (una promoción concreta
// puede cubrir solo una parte). La Sale es un subconjunto acotado del
// catálogo, así que traer hasta este número de piezas por tipo en una sola
// consulta es seguro — nunca ocurre en la vista por defecto (sin ?descuento=),
// que conserva la paginación server-side de siempre.
const SALE_SCAN_SIZE = 500

const TIPOS = ['camisetas', 'gorras', 'combos'] as const
type Tipo = (typeof TIPOS)[number]

const TIPO_LABEL: Record<Tipo, string> = {
  camisetas: 'Camisetas',
  gorras: 'Gorras',
  combos: 'Combos',
}

export const metadata: Metadata = {
  title: 'Sale',
  description:
    'Camisetas, gorras y combos en promoción: descuentos por tiempo limitado en piezas seleccionadas de Madcarmo.',
}

type PageProps = {
  searchParams: Promise<{ page?: string; tipo?: string; descuento?: string }>
}

// El listado sale SIEMPRE de las promociones vigentes (promotions +
// promotion_products), nunca de un flag manual: getSaleTshirtsPage ->
// getTshirtIdsOnSale(), getSaleCapsPage -> getCapIdsOnSale(), getSaleCombosPage
// -> getComboIdsOnSale(). Cada una deduplica targets directos / heredados y las
// banderas "aplicar a todas" (Combos: solo targeting directo). Las tres
// secciones (Camisetas / Gorras / Combos) usan la MISMA fuente de verdad y el
// MISMO cálculo de precio (computeDiscountedPrice, vía las CardsCard) — sin
// lógica de Sale paralela por tipo.
//
// Filtros (reutilizan la navegación por query params, sin estado cliente):
//   * ?tipo=camisetas|gorras|combos -> muestra solo esa sección. Sin ?tipo,
//     vista general con las tres separadas por tipo.
//   * ?descuento=N -> además, solo piezas con una promoción vigente de
//     porcentaje == N que las cubra (se resuelve con el mismo mapa
//     promotionsBy* que ya alimenta el precio de cada card). Alcanzable desde
//     el mega-menú "Sale" del header.
export default async function SalePage({ searchParams }: PageProps) {
  const sp = await searchParams
  const page = Math.max(1, Number(sp.page) || 1)
  const tipo: Tipo | null = TIPOS.includes(sp.tipo as Tipo) ? (sp.tipo as Tipo) : null
  const descuentoRaw = Number(sp.descuento)
  const descuento = Number.isFinite(descuentoRaw) && descuentoRaw > 0 ? Math.floor(descuentoRaw) : null

  const showTshirts = !tipo || tipo === 'camisetas'
  const showCaps = !tipo || tipo === 'gorras'
  const showCombos = !tipo || tipo === 'combos'

  // Con ?descuento= activo se trae el set completo (para filtrar+paginar en
  // memoria); sin él, se conserva la paginación server-side por tipo.
  const fetchSize = descuento ? SALE_SCAN_SIZE : PAGE_SIZE
  const fetchPage = descuento ? 1 : page

  const emptyTshirt: SortedTshirtsPageResult = { items: [], total: 0, promotionsByProduct: new Map() }
  const emptyCaps: CapsPageResult = { items: [], total: 0 }
  const emptyCombos: CombosPageResult = { items: [], total: 0 }

  const [tshirtPage, capPage, comboPage] = await Promise.all([
    showTshirts ? getSaleTshirtsPage({ page: fetchPage, pageSize: fetchSize }) : Promise.resolve(emptyTshirt),
    showCaps ? getSaleCapsPage({ page: fetchPage, pageSize: fetchSize }) : Promise.resolve(emptyCaps),
    showCombos ? getSaleCombosPage({ page: fetchPage, pageSize: fetchSize }) : Promise.resolve(emptyCombos),
  ])

  const { promotionsByProduct } = tshirtPage
  let products = tshirtPage.items
  let caps = capPage.items
  let combos = comboPage.items

  // Promociones vigentes por gorra / combo — mismo patrón en lote que ya usa
  // /gorras y /combos (nunca una consulta por card).
  const [promotionsByCap, promotionsByCombo] = await Promise.all([
    getActivePromotionsForCaps(caps.map((cap) => cap.id)),
    getActivePromotionsForCombos(combos.map((combo) => combo.id)),
  ])

  // ?descuento=N: conserva solo las piezas cubiertas por una promoción vigente
  // de porcentaje exactamente N. Se lee del mismo mapa que alimenta el precio
  // de cada card (promotionsBy*), sin un segundo cálculo de descuentos.
  let tshirtCount = tshirtPage.total
  let capCount = capPage.total
  let comboCount = comboPage.total

  if (descuento) {
    const hasPct = (promos: Promotion[]) =>
      promos.some((p) => p.discount_type === 'percentage' && Math.round(Number(p.discount_value)) === descuento)

    products = products.filter((p) => hasPct(promotionsByProduct.get(p.id) ?? []))
    caps = caps.filter((c) => hasPct(promotionsByCap.get(c.id) ?? []))
    combos = combos.filter((c) => hasPct(promotionsByCombo.get(c.id) ?? []))

    tshirtCount = products.length
    capCount = caps.length
    comboCount = combos.length

    const from = (page - 1) * PAGE_SIZE
    products = products.slice(from, from + PAGE_SIZE)
    caps = caps.slice(from, from + PAGE_SIZE)
    combos = combos.slice(from, from + PAGE_SIZE)
  }

  const [availabilityByVariantId, capAvailabilityByVariantId, availabilityByCombo] = await Promise.all([
    getVariantAvailability(products.flatMap((product) => product.tshirt_variants?.map((v) => v.id) ?? [])),
    getVariantAvailability(
      [],
      caps.map((cap) => cap.cap_variants[0]?.id).filter((id): id is string => Boolean(id))
    ),
    getComboAvailability(combos.map((combo) => combo.id)),
  ])

  const totalPages = Math.max(1, Math.ceil(Math.max(tshirtCount, capCount, comboCount) / PAGE_SIZE))
  const nothing = products.length === 0 && caps.length === 0 && combos.length === 0

  // Preserva tipo + descuento en la paginación.
  const buildHref = (pageNumber: number) => {
    const params = new URLSearchParams()
    if (tipo) params.set('tipo', tipo)
    if (descuento) params.set('descuento', String(descuento))
    params.set('page', String(pageNumber))
    return `${BASE_PATH}?${params.toString()}`
  }

  const tabHref = (nextTipo: Tipo | null) => (nextTipo ? `${BASE_PATH}?tipo=${nextTipo}` : BASE_PATH)
  const tabClass = (active: boolean) =>
    `text-sm rounded-full px-4 py-2 border transition ${
      active
        ? 'bg-black text-white border-black dark:bg-white dark:text-black dark:border-white'
        : 'border-gray-300 dark:border-gray-700 hover:border-black dark:hover:border-gray-400'
    }`

  return (
    <div className="max-w-7xl mx-auto px-6 sm:px-10 py-10">
      <h1 className="text-4xl">Sale</h1>
      <p className="text-gray-700 dark:text-gray-300 mt-2 max-w-2xl">
        Piezas seleccionadas con descuento por tiempo limitado. Aprovecha antes de que termine la promoción.
      </p>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <Link href={tabHref(null)} className={tabClass(!tipo)}>
          Todos
        </Link>
        {TIPOS.map((t) => (
          <Link key={t} href={tabHref(t)} className={tabClass(tipo === t)}>
            {TIPO_LABEL[t]}
          </Link>
        ))}

        {descuento && (
          <span className="ml-1 inline-flex items-center gap-2 rounded-full bg-red-600 text-white text-sm px-3 py-1.5">
            {descuento}% OFF
            <Link
              href={tipo ? `${BASE_PATH}?tipo=${tipo}` : BASE_PATH}
              aria-label="Quitar filtro de descuento"
              className="font-bold leading-none hover:text-red-200"
            >
              ×
            </Link>
          </span>
        )}
      </div>

      {nothing ? (
        <div className="text-gray-400 dark:text-gray-500 py-16 text-center">
          No hay promociones activas para este filtro en este momento.
        </div>
      ) : (
        <>
          {products.length > 0 && (
            <>
              <h2 className="text-2xl mt-10">Camisetas</h2>
              <ProductListView
                listId={GA4_PRODUCT_LISTS.sale_camisetas.id}
                listName={GA4_PRODUCT_LISTS.sale_camisetas.name}
                items={tshirtsToGa4ListItems(products, promotionsByProduct)}
              />
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-8 pt-5">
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
                listId={GA4_PRODUCT_LISTS.sale_gorras.id}
                listName={GA4_PRODUCT_LISTS.sale_gorras.name}
              />
            </>
          )}

          {combos.length > 0 && (
            <>
              <h2 className="text-2xl mt-10">Combos</h2>
              <ComboGrid
                combos={combos}
                emptyMessage=""
                availabilityByCombo={availabilityByCombo}
                promotionsByCombo={promotionsByCombo}
                listId={GA4_PRODUCT_LISTS.sale_combos.id}
                listName={GA4_PRODUCT_LISTS.sale_combos.name}
              />
            </>
          )}
        </>
      )}

      {totalPages > 1 && <Pagination totalPages={totalPages} currentPage={page} buildHref={buildHref} />}
    </div>
  )
}
