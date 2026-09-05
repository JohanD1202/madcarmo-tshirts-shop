'use client'

import { useEffect, useState } from 'react'
import { Heart } from 'lucide-react'
import ProductGrid from '@/components/storefront/ProductGrid'
import CapGrid from '@/components/storefront/CapGrid'
import ComboGrid from '@/components/storefront/ComboGrid'
import { GA4_PRODUCT_LISTS } from '@/lib/analytics/ga4_product_list'
import { useFavorites } from '@/contexts/FavoritesContext'
import type { FavoriteTshirt, FavoriteCap, FavoriteCombo } from '@/lib/services/favorites_service'
import type { ComboAvailability } from '@/types/database'

type FavoritesSectionProps = {
  tshirts: FavoriteTshirt[]
  caps: FavoriteCap[]
  combos: FavoriteCombo[]
  // Disponibilidad dinámica de los combos favoritos, ya resuelta EN LOTE
  // server-side (ver app/mi-cuenta/favoritos/page.tsx -> getComboAvailability)
  // — misma fuente de verdad que /combos y /combos/[slug], nunca una
  // consulta por tarjeta. Se reenvía tal cual a ComboGrid (ver contrato
  // completo de "ausente = agotado, nunca ilimitado" en
  // lib/combos/combo_stock_status.ts).
  comboAvailability: Map<string, Map<string, ComboAvailability>>
}

// `tshirts`/`caps`/`combos` llegan ya resueltos server-side (ver
// app/mi-cuenta/favoritos/page.tsx, mismo patrón que OrdersSection/
// AddressesSection). El filtrado reactivo de abajo (useFavorites().isFavorite,
// la misma fuente de verdad que usan los corazones de ProductCard/CapCard/
// ComboCard/ProductPurchasePanel) es lo que hace que quitar un favorito ACÁ
// MISMO lo haga desaparecer de la lista de inmediato, sin depender de un
// refetch ni de recargar la página — para los tres tipos de producto.
export default function FavoritesSection({ tshirts, caps, combos, comboAvailability }: FavoritesSectionProps) {
  const [visibleTshirts, setVisibleTshirts] = useState(tshirts)
  const [visibleCaps, setVisibleCaps] = useState(caps)
  const [visibleCombos, setVisibleCombos] = useState(combos)
  const { isFavorite, isLoading, hasError } = useFavorites()

  useEffect(() => {
    // Espera a que FavoritesProvider termine de cargar los favoritos —no
    // solo la sesión— antes de reconciliar: favoriteIds arranca vacío
    // hasta que esa consulta responde, así que filtrar antes de tiempo
    // (isLoading todavía en true) vaciaría "Mis Favoritos" por completo en
    // cada recarga, sin nada que lo repueble después (ver bug corregido en
    // FavoritesContext.tsx). Tampoco reconcilia si la consulta falló
    // (hasError): favoriteIds no es confiable en ese caso, y lo correcto
    // es seguir mostrando la lista que ya llegó server-side, no vaciarla.
    if (isLoading || hasError) return
    /* eslint-disable-next-line react-hooks/set-state-in-effect -- reconcilia
       la lista local contra isFavorite (sistema externo: Supabase vía
       FavoritesContext), no una derivación de props/estado. */
    setVisibleTshirts((current) => current.filter(({ tshirt }) => isFavorite('tshirt', tshirt.id)))
    setVisibleCaps((current) => current.filter(({ cap }) => isFavorite('cap', cap.id)))
    setVisibleCombos((current) => current.filter(({ combo }) => isFavorite('combo', combo.id)))
  }, [isFavorite, isLoading, hasError])

  const promotionsByProduct = new Map(visibleTshirts.map(({ tshirt, promotions }) => [tshirt.id, promotions]))
  const promotionsByCap = new Map(visibleCaps.map(({ cap, promotions }) => [cap.id, promotions]))

  const isEmpty = visibleTshirts.length === 0 && visibleCaps.length === 0 && visibleCombos.length === 0

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 dark:bg-gray-900 dark:border-gray-800 p-4 sm:p-8">
      <h2 className="text-lg font-semibold mb-6">Mis favoritos</h2>

      {isEmpty ? (
        <div className="border border-dashed border-gray-200 dark:border-gray-800 rounded-xl p-6 flex flex-col items-center text-center gap-3">
          <div className="w-12 h-12 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center">
            <Heart size={20} className="text-gray-400 dark:text-gray-500" />
          </div>
          <p className="text-sm text-gray-500 dark:text-gray-400">No tienes favoritos guardados.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-10">
          {visibleTshirts.length > 0 && (
            <div>
              <h3 className="font-semibold mb-4">Camisetas favoritas</h3>
              <ProductGrid
                products={visibleTshirts.map(({ tshirt }) => tshirt)}
                promotionsByProduct={promotionsByProduct}
                emptyMessage="No tienes favoritos guardados."
                preserveCardSize
                listId={GA4_PRODUCT_LISTS.favoritos_camisetas.id}
                listName={GA4_PRODUCT_LISTS.favoritos_camisetas.name}
              />
            </div>
          )}

          {visibleCaps.length > 0 && (
            <div>
              <h3 className="font-semibold mb-4">Gorras favoritas</h3>
              <CapGrid
                caps={visibleCaps.map(({ cap }) => cap)}
                promotionsByCap={promotionsByCap}
                emptyMessage="No tienes favoritos guardados."
                preserveCardSize
                listId={GA4_PRODUCT_LISTS.favoritos_gorras.id}
                listName={GA4_PRODUCT_LISTS.favoritos_gorras.name}
              />
            </div>
          )}

          {visibleCombos.length > 0 && (
            <div>
              <h3 className="font-semibold mb-4">Combos favoritos</h3>
              <ComboGrid
                combos={visibleCombos.map(({ combo }) => combo)}
                emptyMessage="No tienes favoritos guardados."
                preserveCardSize
                availabilityByCombo={comboAvailability}
                listId={GA4_PRODUCT_LISTS.favoritos_combos.id}
                listName={GA4_PRODUCT_LISTS.favoritos_combos.name}
              />
            </div>
          )}
        </div>
      )}
    </div>
  )
}
