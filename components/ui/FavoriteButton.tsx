'use client'

import { Heart } from 'lucide-react'
import { useFavorites } from '@/contexts/FavoritesContext'

type FavoriteButtonProps = {
  tshirtId: string
  size?: number
  // Ver FavoritesContext.tsx — solo lo pasa ProductPurchasePanel (detalle
  // de producto), donde sí existe el flujo de "recordar" el favorito tras
  // login/registro. Los corazones de ProductCard lo omiten a propósito.
  authRedirectPath?: string
  className?: string
}

const DEFAULT_CLASSNAME =
  'p-1 rounded-full text-gray-400 hover:text-red-600 dark:text-gray-500 dark:hover:text-red-500 transition shrink-0'

// Único botón de Favoritos de toda la app — usado tanto en ProductCard
// (junto al precio) como en ProductPurchasePanel (detalle, junto a
// "Agregar al carrito"), para que el ícono/estado se vea y se comporte
// exactamente igual en los dos lugares (ver useFavorites: misma fuente de
// verdad, mismo Set favoriteIds).
export default function FavoriteButton({ tshirtId, size = 18, authRedirectPath, className }: FavoriteButtonProps) {
  const { isFavorite, isPending, toggleFavorite } = useFavorites()
  const favorited = isFavorite(tshirtId)
  const pending = isPending(tshirtId)

  function handleClick(e: React.MouseEvent) {
    // El botón vive dentro del <Link> que abre el detalle en ProductCard
    // — sin stopPropagation, cualquier click acá también navegaría al
    // detalle (mismo motivo que handleAddToCart/handleSelectSize en ese
    // mismo archivo).
    e.preventDefault()
    e.stopPropagation()
    if (pending) return
    toggleFavorite(tshirtId, authRedirectPath)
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
