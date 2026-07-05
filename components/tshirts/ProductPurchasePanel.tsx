'use client'

import { useState } from 'react'
import { ShoppingCart } from 'lucide-react'
import type { TshirtVariant } from '@/types/database'
import QuantitySelector from './QuantitySelector'

type ProductPurchasePanelProps = {
  variants: TshirtVariant[]
}

export default function ProductPurchasePanel({ variants }: ProductPurchasePanelProps) {
  const colors = Array.from(new Set(variants.map((v) => v.color)))
  const sizes = Array.from(new Set(variants.map((v) => v.size)))

  const [selectedColor, setSelectedColor] = useState<string | null>(colors[0] ?? null)
  const [selectedSize, setSelectedSize] = useState<string | null>(null)
  const [quantity, setQuantity] = useState(1)

  function isSizeAvailable(size: string) {
    return variants.some((v) =>
      v.size === size && v.available && (!selectedColor || v.color === selectedColor)
    )
  }

  function handleSelectColor(color: string) {
    setSelectedColor(color)

    const stillAvailable = variants.some((v) =>
      v.size === selectedSize && v.color === color && v.available
    )
    if (!stillAvailable) setSelectedSize(null)
  }

  return (
    <div className="flex flex-col gap-8">

      {colors.length > 0 && (
        <div>
          <p className="text-sm font-medium mb-3">Color</p>
          <div className="flex gap-2 flex-wrap">
            {colors.map((color) => (
              <button
                key={color}
                onClick={() => handleSelectColor(color)}
                className={`
                  px-4 py-2 rounded-lg text-sm border transition
                  ${selectedColor === color
                    ? 'bg-black text-white border-black'
                    : 'border-gray-300 hover:border-black'}
                `}
              >
                {color}
              </button>
            ))}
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
                  key={size}
                  disabled={!available}
                  onClick={() => setSelectedSize(size)}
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

      <button
        type="button"
        className="w-full bg-black text-white py-4 rounded-full flex items-center justify-center gap-2 text-sm font-medium tracking-wide hover:bg-gray-800 transition"
      >
        <ShoppingCart size={18} />
        AGREGAR AL CARRITO
      </button>

    </div>
  )
}
