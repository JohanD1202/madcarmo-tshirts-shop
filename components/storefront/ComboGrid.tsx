import ComboCard from '@/components/ui/ComboCard'
import type { Combo, ComboAvailability, Promotion } from '@/types/database'

type ComboGridProps = {
  combos: Combo[]
  emptyMessage: string
  preloadCount?: number
  // Ver comentario equivalente en ProductGrid.tsx/CapGrid.tsx (mismo motivo:
  // encoger la grilla dentro de un contenedor más angosto que max-w-7xl,
  // usado por FavoritesSection.tsx).
  preserveCardSize?: boolean
  // Disponibilidad dinámica de TODOS los combos visibles, resuelta EN LOTE
  // por el llamador (app/combos/page.tsx / app/mi-cuenta/favoritos/page.tsx
  // -> getComboAvailability(combos.map(c => c.id)), una sola consulta —
  // nunca una por tarjeta, ver requisito de rendimiento). combo_id ->
  // Map<talla, ComboAvailability>, mismo shape que ya devuelve
  // getComboAvailability. Opcional/ausente = el llamador no la resolvió
  // (no debería pasar en /combos ni Favoritos, pero deja a ComboCard con su
  // contrato seguro por defecto: sin datos = agotado, ver
  // lib/combos/combo_stock_status.ts).
  availabilityByCombo?: Map<string, Map<string, ComboAvailability>>
  // Promociones vigentes por combo (getActivePromotionsForCombos) — opcional:
  // un llamador que no las pasa (ej. Favoritos, un client component) deja las
  // ComboCard a precio base, igual que antes. Mismo contrato que
  // CapGrid.promotionsByCap.
  promotionsByCombo?: Map<string, Promotion[]>
}

// Reducido de CapGrid.tsx (ver ese archivo) para Combo[] en vez de Cap[]:
// mismo layout de grilla, renderizando ComboCard en vez de CapCard. Usado
// por /combos y por "Combos favoritos" (FavoritesSection.tsx).
export default function ComboGrid({ combos, emptyMessage, preloadCount = 4, preserveCardSize = false, availabilityByCombo, promotionsByCombo }: ComboGridProps) {
  if (combos.length === 0) {
    return <div className="text-gray-400 dark:text-gray-500 py-16 text-center">{emptyMessage}</div>
  }

  // Celular (< sm): 2 tarjetas por fila con gap reducido. sm+ queda igual
  // que antes (mismo grid y gap-8 por breakpoint).
  const gridClassName = preserveCardSize
    ? 'grid gap-3 sm:gap-8 pt-5 [grid-template-columns:repeat(auto-fill,minmax(150px,1fr))] sm:[grid-template-columns:repeat(auto-fill,minmax(212px,1fr))]'
    : 'grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-8 pt-5'

  return (
    <div className={gridClassName}>
      {combos.map((combo, index) => (
        <ComboCard
          key={combo.id}
          id={combo.id}
          slug={combo.slug}
          name={combo.name}
          reference={combo.reference}
          image={combo.combo_images[0]?.url ?? '/images/placeholder-product.png'}
          secondaryImage={combo.combo_images[1]?.url ?? combo.combo_images[0]?.url ?? '/images/placeholder-product.png'}
          price={combo.price}
          sizes={combo.sizes}
          promotions={promotionsByCombo?.get(combo.id) ?? []}
          preload={index < preloadCount}
          availability={availabilityByCombo?.get(combo.id)}
        />
      ))}
    </div>
  )
}
