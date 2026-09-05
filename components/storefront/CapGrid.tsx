import CapCard from '@/components/ui/CapCard'
import ProductListView from '@/components/analytics/ProductListView'
import { capsToGa4ListItems } from '@/lib/analytics/ga4_product_list'
import type { Cap, Promotion, VariantAvailability } from '@/types/database'

type CapGridProps = {
  caps: Cap[]
  emptyMessage: string
  preloadCount?: number
  // Ver comentario equivalente en ProductGrid.tsx (mismo motivo: encoger la
  // grilla dentro de un contenedor más angosto que max-w-7xl).
  preserveCardSize?: boolean
  // Promociones vigentes por gorra (getActivePromotionsForCaps) — opcional:
  // un llamador que no las pasa (ej. Favoritos, un client component) deja
  // las CapCard a precio base, igual que antes.
  promotionsByCap?: Map<string, Promotion[]>
  // Fase 4A (corrección "límite de cantidad de gorras"): disponibilidad
  // real por variante, resuelta server-side por el llamador (ver
  // app/gorras/page.tsx). Opcional — un llamador que no la pasa (ej.
  // FavoritesSection.tsx, un client component) deja las CapCard sin
  // indicador de stock, mismo comportamiento que antes de esta corrección.
  availabilityByVariantId?: Map<string, VariantAvailability>
  // Medición GA4 (view_item_list): par estable { id, name } de la lista que
  // representa esta grilla en ESTA superficie — ver GA4_PRODUCT_LISTS. Si no
  // se pasan ambos, la grilla no emite ningún evento (comportamiento previo).
  listId?: string
  listName?: string
}

// Reducido de ProductGrid.tsx (ver ese archivo) para Cap[] en vez de
// Tshirt[]: mismo layout de grilla, renderizando CapCard en vez de
// ProductCard. Usado por /gorras y /sale.
export default function CapGrid({ caps, emptyMessage, preloadCount = 4, preserveCardSize = false, availabilityByVariantId, promotionsByCap, listId, listName }: CapGridProps) {
  if (caps.length === 0) {
    return <div className="text-gray-400 dark:text-gray-500 py-16 text-center">{emptyMessage}</div>
  }

  // Celular (< sm): 2 tarjetas por fila con gap reducido. sm+ queda igual
  // que antes (mismo grid y gap-8 por breakpoint).
  const gridClassName = preserveCardSize
    ? 'grid gap-3 sm:gap-8 pt-5 [grid-template-columns:repeat(2,minmax(0,1fr))] sm:[grid-template-columns:repeat(auto-fill,minmax(212px,1fr))]'
    : 'grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-8 pt-5'

  return (
    <>
      {listId && listName && (
        <ProductListView
          listId={listId}
          listName={listName}
          items={capsToGa4ListItems(caps, promotionsByCap)}
        />
      )}
      <div className={gridClassName}>
      {caps.map((cap, index) => (
        <CapCard
          key={cap.id}
          id={cap.id}
          slug={cap.slug}
          name={cap.name}
          reference={cap.reference}
          image={cap.cap_images[0]?.url ?? '/images/placeholder-product.png'}
          secondaryImage={cap.cap_images[1]?.url ?? cap.cap_images[0]?.url ?? '/images/placeholder-product.png'}
          price={cap.price}
          color={cap.color}
          variant={cap.cap_variants[0]}
          promotions={promotionsByCap?.get(cap.id) ?? []}
          preload={index < preloadCount}
          availability={cap.cap_variants[0] ? availabilityByVariantId?.get(cap.cap_variants[0].id) : undefined}
        />
      ))}
      </div>
    </>
  )
}
