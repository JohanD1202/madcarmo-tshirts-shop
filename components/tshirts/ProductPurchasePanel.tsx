'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter, usePathname, useSearchParams } from 'next/navigation'
import { ShoppingCart } from 'lucide-react'
import type { TshirtVariant } from '@/types/database'
import { compareSizes } from '@/lib/constants/size_order'
import { DEFAULT_VARIANT_STOCK } from '@/lib/cart/cart_constants'
import { useCart } from '@/contexts/CartContext'
import { useCartDrawer } from '@/contexts/CartDrawerContext'
import { useToast } from '@/contexts/ToastContext'
import { useFavorites } from '@/contexts/FavoritesContext'
import FormAlert from '@/components/admin/FormAlert'
import ColorSelector from '@/components/ui/ColorSelector'
import SizeSelector from '@/components/ui/SizeSelector'
import FavoriteButton from '@/components/ui/FavoriteButton'
import QuantitySelector from './QuantitySelector'

type ProductPurchasePanelProps = {
  tshirtId: string
  slug: string
  name: string
  reference: string
  price: number
  originalPrice: number
  freeShipping: boolean
  image: string
  variants: TshirtVariant[]
}

export default function ProductPurchasePanel({
  tshirtId,
  slug,
  name,
  reference,
  price,
  originalPrice,
  freeShipping,
  image,
  variants,
}: ProductPurchasePanelProps) {
  const colors = Array.from(new Set(variants.map((v) => v.color)))
  const sizes = Array.from(new Set(variants.map((v) => v.size))).sort(compareSizes)

  const [selectedColor, setSelectedColor] = useState<string | null>(colors[0] ?? null)
  const [selectedSize, setSelectedSize] = useState<string | null>(null)
  const [quantity, setQuantity] = useState(1)
  const [error, setError] = useState<string | null>(null)

  const { addItem } = useCart()
  const { open: openCartDrawer } = useCartDrawer()
  const { showToast } = useToast()
  const { isAuthenticated, addFavorite } = useFavorites()
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const favoriteParamProcessed = useRef(false)

  // Caso "usuario no autenticado → se autentica": el corazón de acá (ver
  // FavoriteButton más abajo) manda a /login o /registro con
  // ?next=<esta-ruta>?favorite=<tshirtId> cuando no hay sesión (ver
  // FavoritesContext.tsx). Al volver ya autenticado, se guarda el
  // favorito automáticamente una sola vez y se limpia el query param —
  // así una recarga o volver atrás no lo vuelve a disparar. Espera a
  // `isAuthenticated` (no solo a que exista `user`) para no arriesgar
  // marcar el flujo como "procesado" antes de que FavoritesProvider
  // termine de resolver la sesión.
  useEffect(() => {
    const favoriteParam = searchParams.get('favorite')
    if (!favoriteParam || favoriteParam !== tshirtId) return
    if (!isAuthenticated || favoriteParamProcessed.current) return

    favoriteParamProcessed.current = true
    addFavorite('tshirt', tshirtId)

    const params = new URLSearchParams(searchParams.toString())
    params.delete('favorite')
    const query = params.toString()
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
  }, [searchParams, tshirtId, isAuthenticated, addFavorite, pathname, router])

  function isSizeAvailable(size: string) {
    return variants.some((v) =>
      v.size === size && v.available && (!selectedColor || v.color === selectedColor)
    )
  }

  function handleSelectColor(color: string) {
    setSelectedColor(color)
    setError(null)

    const stillAvailable = variants.some((v) =>
      v.size === selectedSize && v.color === color && v.available
    )
    if (!stillAvailable) setSelectedSize(null)
  }

  function handleAddToCart() {
    if (colors.length > 0 && !selectedColor) {
      setError('Selecciona un color')
      return
    }

    if (sizes.length > 0 && !selectedSize) {
      setError('Selecciona una talla')
      return
    }

    const variant = variants.find(
      (v) => v.size === selectedSize && (!selectedColor || v.color === selectedColor) && v.available
    )

    if (!variant) {
      setError('Esta combinación de color y talla no está disponible')
      return
    }

    if (quantity < 1) {
      setError('Selecciona una cantidad válida')
      return
    }

    setError(null)

    addItem({
      productType: 'tshirt',
      productId: tshirtId,
      variantId: variant.id,
      name,
      slug,
      reference,
      color: variant.color,
      size: variant.size,
      price,
      originalPrice,
      freeShipping,
      image,
      quantity,
      stock: DEFAULT_VARIANT_STOCK,
    })

    showToast(`${name} se agregó al carrito`)
    openCartDrawer()
    setQuantity(1)
  }

  return (
    <div className="flex flex-col gap-8">

      {colors.length > 0 && (
        <div>
          <p className="text-sm font-medium mb-3">Color</p>
          <ColorSelector
            colors={colors}
            isSelected={(color) => selectedColor === color}
            onSelect={handleSelectColor}
          />
        </div>
      )}

      {sizes.length > 0 && (
        <div>
          <p className="text-sm font-medium mb-3">Talla</p>
          <SizeSelector
            sizes={sizes}
            isSelected={(size) => selectedSize === size}
            isDisabled={(size) => !isSizeAvailable(size)}
            selectedClassName="bg-black text-white border-black dark:bg-white dark:text-black dark:border-white"
            onSelect={(size) => {
              setSelectedSize((current) => (current === size ? null : size))
              setError(null)
            }}
          />
        </div>
      )}

      <div>
        <p className="text-sm font-medium mb-3">Cantidad</p>
        <QuantitySelector value={quantity} onChange={setQuantity} />
      </div>

      <FormAlert error={error ?? undefined} />

      <div className="flex gap-3">
        <button
          type="button"
          onClick={handleAddToCart}
          className="flex-1 bg-black text-white py-4 rounded-full flex items-center justify-center gap-2 text-sm font-medium tracking-wide hover:bg-gray-800 dark:bg-black dark:text-white dark:hover:bg-gray-800 transition"
        >
          <ShoppingCart size={18} />
          AGREGAR AL CARRITO
        </button>

        <FavoriteButton
          productType="tshirt"
          productId={tshirtId}
          size={18}
          authRedirectPath={pathname}
          className="w-14 h-14 shrink-0 rounded-full border border-gray-300 dark:border-gray-700 flex items-center justify-center hover:border-black dark:hover:border-gray-300 transition"
        />
      </div>

    </div>
  )
}
