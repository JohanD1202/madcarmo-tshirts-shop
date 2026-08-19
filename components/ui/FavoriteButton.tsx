'use client'

import { Heart } from 'lucide-react'
import { useFavorites, type FavoriteProductType } from '@/contexts/FavoritesContext'

type FavoriteButtonProps = {
  productType: FavoriteProductType
  productId: string
  size?: number
  // Ver FavoritesContext.tsx — solo lo pasa ProductPurchasePanel (detalle
  // de producto), donde sí existe el flujo de "recordar" el favorito tras
  // login/registro. Los corazones de las Cards (ProductCard/CapCard/
  // ComboCard) lo omiten a propósito.
  authRedirectPath?: string
  className?: string
}

const DEFAULT_CLASSNAME =
  'p-1 rounded-full text-gray-400 hover:text-red-600 dark:text-gray-500 dark:hover:text-red-500 transition shrink-0'

// Único botón de Favoritos de toda la app — usado tanto en las Cards de
// catálogo (ProductCard/CapCard/ComboCard, junto al precio) como en
// ProductPurchasePanel (detalle de camiseta, junto a "Agregar al
// carrito"), para que el ícono/estado se vea y se comporte exactamente
// igual en los tres tipos de producto (ver useFavorites: misma fuente de
// verdad, mismo Set favoriteIds, ahora indexado por productType+productId).
export default function FavoriteButton({ productType, productId, size = 18, authRedirectPath, className }: FavoriteButtonProps) {
  const { isFavorite, isPending, toggleFavorite } = useFavorites()
  const favorited = isFavorite(productType, productId)
  const pending = isPending(productType, productId)

  function handleClick(e: React.MouseEvent) {
    // El botón vive dentro del <Link> que abre el detalle en las Cards —
    // sin stopPropagation, cualquier click acá también navegaría al
    // detalle (mismo motivo que handleAddToCart/handleSelectSize en esos
    // mismos archivos).
    e.preventDefault()
    e.stopPropagation()
    if (pending) return
    toggleFavorite(productType, productId, authRedirectPath)
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={pending}
      aria-label={favorited ? 'Quitar de Favoritos' : 'Agregar a Favoritos'}
      aria-pressed={favorited}
      className={`${className ?? DEFAULT_CLASSNAME} disabled:opacity-50 disabled:cursor-not-allowed`}
    >
      <Heart
        size={size}
        className={favorited ? 'fill-red-600 text-red-600 dark:fill-red-500 dark:text-red-500' : ''}
      />
    </button>
  )
}
