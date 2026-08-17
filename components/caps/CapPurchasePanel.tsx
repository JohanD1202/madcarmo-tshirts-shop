'use client'

import { useState } from 'react'
import { ShoppingCart } from 'lucide-react'
import type { CapVariant } from '@/types/database'
import { DEFAULT_VARIANT_STOCK } from '@/lib/cart/cart_constants'
import { useCart } from '@/contexts/CartContext'
import { useCartDrawer } from '@/contexts/CartDrawerContext'
import { useToast } from '@/contexts/ToastContext'
import FormAlert from '@/components/admin/FormAlert'
import ColorSelector from '@/components/ui/ColorSelector'
import SizeSelector from '@/components/ui/SizeSelector'
import QuantitySelector from '@/components/tshirts/QuantitySelector'

type CapPurchasePanelProps = {
  capId: string
  slug: string
  name: string
  reference: string
  price: number
  // Color único y fijo de la gorra — se muestra con el mismo ColorSelector
  // que ProductPurchasePanel, solo que con una única opción ya seleccionada
  // (nada que elegir, ver comentario más abajo).
  color: string
  image: string
  // Siempre exactamente una, talla 'U' (ver createCap en caps_service.ts) —
  // se muestra con el mismo SizeSelector que ProductPurchasePanel, fija y
  // sin poder deseleccionarse (ver comentario más abajo).
  variant: CapVariant
}

// Reducido de components/tshirts/ProductPurchasePanel.tsx (ver ese
// archivo): sin FavoriteButton (favoritos es exclusivo de camisetas,
// favorites.tshirt_id no tiene equivalente para cap) y sin
// price/originalPrice/freeShipping como props independientes — Gorras no
// participa del sistema de promociones en este alcance, así que el precio
// final es siempre `price` tal cual. Color y talla SÍ reutilizan
// ColorSelector/SizeSelector (mismos componentes de visualización que
// camisetas, ver requisito "no crear una implementación paralela") con un
// único valor ya seleccionado — no hay nada que elegir (una gorra tiene un
// único color y una única talla universal 'U'), pero el círculo/cuadrito se
// ve y se comporta exactamente igual que en el detalle de una camiseta.
// `isSelected` siempre `true` y `onSelect` un no-op: no existe otro valor
// contra el cual alternar, así que un click en "U" nunca la deselecciona ni
// permite elegir otra talla.
export default function CapPurchasePanel({ capId, slug, name, reference, price, color, image, variant }: CapPurchasePanelProps) {
  const [quantity, setQuantity] = useState(1)
  const [error, setError] = useState<string | null>(null)

  const { addItem } = useCart()
  const { open: openCartDrawer } = useCartDrawer()
  const { showToast } = useToast()

  function handleAddToCart() {
    if (!variant.available) {
      setError('Esta gorra no está disponible')
      return
    }

    if (quantity < 1) {
      setError('Selecciona una cantidad válida')
      return
    }

    setError(null)

    addItem({
      productType: 'cap',
      productId: capId,
      variantId: variant.id,
      name,
      slug,
      reference,
      color,
      size: variant.size,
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

      <div>
        <p className="text-sm font-medium mb-3">Color</p>
        <ColorSelector colors={[color]} isSelected={() => true} onSelect={() => {}} />
      </div>

      <div>
        <p className="text-sm font-medium mb-3">Talla</p>
        <SizeSelector
          sizes={[variant.size]}
          isSelected={() => true}
          onSelect={() => {}}
          selectedClassName="bg-black text-white border-black dark:bg-white dark:text-black dark:border-white"
        />
      </div>

      <div>
        <p className="text-sm font-medium mb-3">Cantidad</p>
        <QuantitySelector value={quantity} onChange={setQuantity} />
      </div>

      <FormAlert error={error ?? undefined} />

      <button
        type="button"
        onClick={handleAddToCart}
        disabled={!variant.available}
        className="w-full bg-black text-white py-4 rounded-full flex items-center justify-center gap-2 text-sm font-medium tracking-wide hover:bg-gray-800 dark:bg-black dark:text-white dark:hover:bg-gray-800 transition disabled:opacity-50"
      >
        <ShoppingCart size={18} />
        AGREGAR AL CARRITO
      </button>

    </div>
  )
}
