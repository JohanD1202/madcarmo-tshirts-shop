'use client'

import { useEffect, useState } from 'react'
import { Heart } from 'lucide-react'
import ProductGrid from '@/components/storefront/ProductGrid'
import { useFavorites } from '@/contexts/FavoritesContext'
import type { FavoriteTshirt } from '@/lib/services/favorites_service'

type FavoritesSectionProps = {
  items: FavoriteTshirt[]
}

// `items` llega ya resuelto server-side (ver app/mi-cuenta/favoritos/
// page.tsx, mismo patrón que OrdersSection/AddressesSection). El filtrado
// reactivo de abajo (useFavorites().favoriteIds, la misma fuente de verdad
// que usan los corazones de ProductCard/ProductPurchasePanel) es lo que
// hace que quitar un favorito ACÁ MISMO lo haga desaparecer de la lista de
// inmediato, sin depender de un refetch ni de recargar la página.
export default function FavoritesSection({ items }: FavoritesSectionProps) {
  const [visibleItems, setVisibleItems] = useState(items)
  const { favoriteIds, isLoading, hasError } = useFavorites()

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
       la lista local contra favoriteIds (sistema externo: Supabase vía
       FavoritesContext), no una derivación de props/estado. */
    setVisibleItems((current) => current.filter(({ tshirt }) => favoriteIds.has(tshirt.id)))
  }, [favoriteIds, isLoading, hasError])

  const promotionsByProduct = new Map(visibleItems.map(({ tshirt, promotions }) => [tshirt.id, promotions]))

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 dark:bg-gray-900 dark:border-gray-800 p-6 sm:p-8">
      <h2 className="text-lg font-semibold mb-6">Mis favoritos</h2>

      {visibleItems.length === 0 ? (
        <div className="border border-dashed border-gray-200 dark:border-gray-800 rounded-xl p-6 flex flex-col items-center text-center gap-3">
          <div className="w-12 h-12 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center">
            <Heart size={20} className="text-gray-400 dark:text-gray-500" />
          </div>
          <p className="text-sm text-gray-500 dark:text-gray-400">No tienes favoritos guardados.</p>
        </div>
      ) : (
        <ProductGrid
          products={visibleItems.map(({ tshirt }) => tshirt)}
          promotionsByProduct={promotionsByProduct}
          emptyMessage="No tienes favoritos guardados."
          preserveCardSize
        />
      )}
    </div>
  )
}
