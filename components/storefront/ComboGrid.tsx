import ComboCard from '@/components/ui/ComboCard'
import type { Combo } from '@/types/database'

type ComboGridProps = {
  combos: Combo[]
  emptyMessage: string
  preloadCount?: number
  // Ver comentario equivalente en ProductGrid.tsx/CapGrid.tsx (mismo motivo:
  // encoger la grilla dentro de un contenedor más angosto que max-w-7xl,
  // usado por FavoritesSection.tsx).
  preserveCardSize?: boolean
}

// Reducido de CapGrid.tsx (ver ese archivo) para Combo[] en vez de Cap[]:
// mismo layout de grilla, renderizando ComboCard en vez de CapCard. Usado
// por /combos.
export default function ComboGrid({ combos, emptyMessage, preloadCount = 4, preserveCardSize = false }: ComboGridProps) {
  if (combos.length === 0) {
    return <div className="text-gray-400 dark:text-gray-500 py-16 text-center">{emptyMessage}</div>
  }

  const gridClassName = preserveCardSize
    ? 'grid gap-8 pt-5 [grid-template-columns:repeat(auto-fill,minmax(212px,1fr))]'
    : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 pt-5'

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
          preload={index < preloadCount}
        />
      ))}
    </div>
  )
}
