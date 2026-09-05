import ProductCard from '@/components/ui/ProductCard'
import ProductListView from '@/components/analytics/ProductListView'
import { tshirtsToGa4ListItems } from '@/lib/analytics/ga4_product_list'
import type { Promotion, Tshirt, VariantAvailability } from '@/types/database'

type ProductGridProps = {
  products: Tshirt[]
  promotionsByProduct: Map<string, Promotion[]>
  emptyMessage: string
  preloadCount?: number
  // Corrección "límite de cantidad de camisetas" (mismo criterio que
  // CapGrid.tsx): disponibilidad real por variante, resuelta server-side
  // por el llamador. undefined = no gestionada (comportamiento anterior).
  availabilityByVariantId?: Map<string, VariantAvailability>
  // Ver FavoritesSection.tsx: dentro de Mi Cuenta el contenedor es más
  // angosto que el del catálogo (max-w-5xl vs max-w-7xl, más el padding
  // propio de esa sección) — con las columnas fraccionarias de abajo
  // (sm:grid-cols-2 lg:grid-cols-4, que dividen el ancho disponible en N
  // partes iguales) eso encogía cada card por debajo de su tamaño real en
  // el catálogo. En celular se muestran 2 cards por fila, igual que el
  // catálogo (/hombre, /sale…), para que no se vean gigantes. En sm+,
  // 212px es el ancho mínimo real de una card del catálogo (lg:grid-cols-4
  // dentro de max-w-7xl, medido en el breakpoint lg más angosto posible,
  // 1024px de viewport) — con auto-fill + minmax, una card nunca baja de
  // ese ancho: si no entran 4 por fila, entran menos, nunca se encogen
  // para completar la fila.
  preserveCardSize?: boolean
  // Medición GA4 (view_item_list): par estable { id, name } de la lista que
  // representa esta grilla en ESTA superficie — ver GA4_PRODUCT_LISTS. Si no
  // se pasan ambos, la grilla no emite ningún evento (comportamiento previo).
  listId?: string
  listName?: string
}

// Grid de resultados reutilizado por los listados de género (/hombre,
// /mujer, /ninos, /unisex) y por /buscar — mismo layout y misma tarjeta
// (ProductCard) en los dos casos, sin duplicar este bloque en cada página.
export default function ProductGrid({ products, promotionsByProduct, emptyMessage, preloadCount = 4, preserveCardSize = false, availabilityByVariantId, listId, listName }: ProductGridProps) {
  if (products.length === 0) {
    return <div className="text-gray-400 dark:text-gray-500 py-16 text-center">{emptyMessage}</div>
  }

  // Celular (< sm): 2 tarjetas por fila con gap reducido (gap-3) para que
  // quepan sin desbordar. sm+ (tablet/escritorio) queda EXACTAMENTE igual
  // que antes (gap-8 y el mismo número de columnas por breakpoint).
  const gridClassName = preserveCardSize
    ? 'grid gap-3 sm:gap-8 pt-5 [grid-template-columns:repeat(2,minmax(0,1fr))] sm:[grid-template-columns:repeat(auto-fill,minmax(212px,1fr))]'
    : 'grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-8 pt-5'

  return (
    <>
      {listId && listName && (
        <ProductListView
          listId={listId}
          listName={listName}
          items={tshirtsToGa4ListItems(products, promotionsByProduct)}
        />
      )}
      <div className={gridClassName}>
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
          preload={index < preloadCount}
          availabilityByVariantId={availabilityByVariantId}
        />
      ))}
      </div>
    </>
  )
}
