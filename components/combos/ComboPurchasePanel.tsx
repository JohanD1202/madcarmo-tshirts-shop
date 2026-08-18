'use client'

import { useState } from 'react'
import { ShoppingCart } from 'lucide-react'
import type { Size } from '@/types/database'
import { DEFAULT_VARIANT_STOCK } from '@/lib/cart/cart_constants'
import { useCart } from '@/contexts/CartContext'
import { useCartDrawer } from '@/contexts/CartDrawerContext'
import { useToast } from '@/contexts/ToastContext'
import FormAlert from '@/components/admin/FormAlert'
import SizeSelector from '@/components/ui/SizeSelector'
import QuantitySelector from '@/components/tshirts/QuantitySelector'

// Mismo sentinel que ComboCard.tsx (ver ese archivo) para un combo sin
// camisetas incluidas (sizes vacío).
const UNIVERSAL_SIZE = 'U'

type ComboPurchasePanelProps = {
  comboId: string
  slug: string
  name: string
  reference: string
  price: number
  image: string
  // combo.sizes — vacío si el combo no incluye ninguna camiseta (ver
  // comentario de Combo.sizes en types/database.ts).
  sizes: Size[]
}

// Reducido de components/caps/CapPurchasePanel.tsx (ver ese archivo): sin
// ColorSelector (un Combo no tiene color, igual motivo que Gorras no tiene
// selector de color propio — acá directamente no hay ninguno) y sin
// FavoriteButton (favoritos es exclusivo de Camisetas). A diferencia de
// Gorras, la talla SÍ es elegible cuando el combo trae más de una (mismo
// SizeSelector que ProductPurchasePanel, selección única) — cuando
// `sizes` viene vacío (combo sin camisetas) se usa el mismo sentinel 'U'
// que ComboCard, sin selector visible, igual criterio que CapPurchasePanel.
export default function ComboPurchasePanel({ comboId, slug, name, reference, price, image, sizes }: ComboPurchasePanelProps) {
  const hasSizeChoice = sizes.length > 0

  const [selectedSize, setSelectedSize] = useState<string | null>(hasSizeChoice ? null : UNIVERSAL_SIZE)
  const [quantity, setQuantity] = useState(1)
  const [error, setError] = useState<string | null>(null)

  const { addItem } = useCart()
  const { open: openCartDrawer } = useCartDrawer()
  const { showToast } = useToast()

  function handleAddToCart() {
    if (hasSizeChoice && !selectedSize) {
      setError('Selecciona una talla')
      return
    }

    if (quantity < 1) {
      setError('Selecciona una cantidad válida')
      return
    }

    setError(null)

    addItem({
      productType: 'combo',
      productId: comboId,
      // Sin tabla de variantes propia: el id del combo hace de variantId
      // (ver types/cart.ts) — `size` desambigua líneas de distinta talla
      // del mismo combo (ver isSameLine en cart_utils.ts).
      variantId: comboId,
      name,
      slug,
      reference,
      color: '',
      size: selectedSize as Size,
      price,
      originalPrice: price,
      freeShipping: false,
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

      {hasSizeChoice && (
        <div>
          <p className="text-sm font-medium mb-3">Talla</p>
          <SizeSelector
            sizes={sizes}
            isSelected={(size) => selectedSize === size}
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

      <button
        type="button"
        onClick={handleAddToCart}
        className="w-full bg-black text-white py-4 rounded-full flex items-center justify-center gap-2 text-sm font-medium tracking-wide hover:bg-gray-800 dark:bg-black dark:text-white dark:hover:bg-gray-800 transition"
      >
        <ShoppingCart size={18} />
        AGREGAR AL CARRITO
      </button>

    </div>
  )
}
