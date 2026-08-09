'use client'

import { useState } from 'react'
import { Heart, ShoppingCart } from 'lucide-react'
import type { TshirtVariant } from '@/types/database'
import { compareSizes } from '@/lib/constants/size_order'
import { DEFAULT_VARIANT_STOCK } from '@/lib/cart/cart_constants'
import { useCart } from '@/contexts/CartContext'
import { useCartDrawer } from '@/contexts/CartDrawerContext'
import { useToast } from '@/contexts/ToastContext'
import FormAlert from '@/components/admin/FormAlert'
import ColorSelector from '@/components/ui/ColorSelector'
import SizeSelector from '@/components/ui/SizeSelector'
import QuantitySelector from './QuantitySelector'

type ProductPurchasePanelProps = {
  tshirtId: string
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
      tshirtId,
      variantId: variant.id,
      name,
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

        <button
          type="button"
          aria-label="Agregar a favoritos"
          className="w-14 h-14 shrink-0 rounded-full border border-gray-300 dark:border-gray-700 flex items-center justify-center hover:border-black dark:hover:border-gray-300 transition"
        >
          <Heart size={18} />
        </button>
      </div>

    </div>
  )
}
