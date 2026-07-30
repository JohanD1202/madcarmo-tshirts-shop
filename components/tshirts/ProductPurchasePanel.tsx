'use client'

import { useState } from 'react'
import { Heart, ShoppingCart } from 'lucide-react'
import type { TshirtVariant } from '@/types/database'
import { getColorValue } from '@/lib/constants/color_map'
import { formatColorName } from '@/lib/utils/format_color_name'
import { compareSizes } from '@/lib/constants/size_order'
import { DEFAULT_VARIANT_STOCK } from '@/lib/cart/cart_constants'
import { useCart } from '@/contexts/CartContext'
import { useCartDrawer } from '@/contexts/CartDrawerContext'
import { useToast } from '@/contexts/ToastContext'
import FormAlert from '@/components/admin/FormAlert'
import QuantitySelector from './QuantitySelector'

type ProductPurchasePanelProps = {
  tshirtId: string
  name: string
  price: number
  originalPrice: number
  freeShipping: boolean
  image: string
  variants: TshirtVariant[]
}

export default function ProductPurchasePanel({
  tshirtId,
  name,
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
          <div className="flex gap-3 flex-wrap">
            {colors.map((color) => {
              const isSelected = selectedColor === color
              return (
                <button
                  key={`color-${color}`}
                  type="button"
                  onClick={() => handleSelectColor(color)}
                  aria-label={formatColorName(color)}
                  aria-pressed={isSelected}
                  title={formatColorName(color)}
                  className={`
                    w-9 h-9 rounded-full border transition
                    ${isSelected
                      ? 'border-black ring-2 ring-black ring-offset-2'
                      : 'border-gray-300 hover:border-gray-500'}
                  `}
                  style={{ backgroundColor: getColorValue(color) }}
                />
              )
            })}
          </div>
        </div>
      )}

      {sizes.length > 0 && (
        <div>
          <p className="text-sm font-medium mb-3">Talla</p>
          <div className="flex gap-2 flex-wrap">
            {sizes.map((size) => {
              const available = isSizeAvailable(size)
              return (
                <button
                  key={`size-${size}`}
                  type="button"
                  disabled={!available}
                  onClick={() => {
                    setSelectedSize(size)
                    setError(null)
                  }}
                  className={`
                    w-12 h-12 rounded-lg text-sm border transition
                    ${!available
                      ? 'text-gray-300 border-gray-200 cursor-not-allowed line-through'
                      : selectedSize === size
                        ? 'bg-black text-white border-black'
                        : 'border-gray-300 hover:border-black'}
                  `}
                >
                  {size}
                </button>
              )
            })}
          </div>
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
          className="flex-1 bg-black text-white py-4 rounded-full flex items-center justify-center gap-2 text-sm font-medium tracking-wide hover:bg-gray-800 transition"
        >
          <ShoppingCart size={18} />
          AGREGAR AL CARRITO
        </button>

        <button
          type="button"
          aria-label="Agregar a favoritos"
          className="w-14 h-14 shrink-0 rounded-full border border-gray-300 flex items-center justify-center hover:border-black transition"
        >
          <Heart size={18} />
        </button>
      </div>

    </div>
  )
}
