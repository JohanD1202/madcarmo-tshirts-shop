'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ShoppingCart } from 'lucide-react'
import { compareSizes } from '@/lib/constants/size_order'
import { useCart } from '@/contexts/CartContext'
import { useCartDrawer } from '@/contexts/CartDrawerContext'
import { useToast } from '@/contexts/ToastContext'
import { DEFAULT_VARIANT_STOCK } from '@/lib/cart/cart_constants'
import type { Size } from '@/types/database'
import FavoriteButton from './FavoriteButton'
import ProductCardQuantityControl from './ProductCardQuantityControl'
import ProductCardImage from './ProductCardImage'

// Talla universal usada cuando el combo no incluye ninguna camiseta (por lo
// tanto `sizes` viene vacío, ver comentario de combo.sizes en
// types/database.ts) — mismo sentinel que ya usa Gorras (CapSize = 'U') para
// "no hay nada que elegir".
const UNIVERSAL_SIZE = 'U'

type ComboCardProps = {
  id: string
  slug: string
  image: string
  secondaryImage: string
  name: string
  reference: string
  price: number
  // Tallas planas del combo (aplican a todas las camisetas incluidas) — sin
  // `available` por talla, a diferencia de TshirtVariant: un Combo no tiene
  // tabla de variantes propia, así que todas las tallas listadas se tratan
  // como disponibles (mismo criterio que ya usa app/combos/[slug]/page.tsx
  // al mostrar "Tallas disponibles").
  sizes: Size[]
  preload?: boolean
}

// Calcado de ProductCard.tsx (ver ese archivo para el razonamiento
// detallado de cada pieza): mismo ProductCardImage/ProductCardQuantityControl/
// panel inferior con tallas + botón "AGREGAR AL CARRITO", mismo
// FavoriteButton junto al precio (ver FavoriteButton.tsx/
// FavoritesContext.tsx: Favoritos soporta los tres tipos de producto).
// Difiere en que un Combo no tiene color (no hay ColorSelector ni selección
// de color en addItem) y sus tallas no tienen `available` individual —
// todas se consideran disponibles. Sin referencia en la Info (ver
// requisito "quitar completamente la referencia") — a diferencia de
// ProductCard, que no la mostraba de todos modos.
export default function ComboCard({ id, slug, image, secondaryImage, name, reference, price, sizes, preload = false }: ComboCardProps) {
  const [showOverlay, setShowOverlay] = useState(false)

  const sortedSizes = [...sizes].sort(compareSizes)
  const hasSizeChoice = sortedSizes.length > 0

  const [selectedSize, setSelectedSize] = useState<string | null>(hasSizeChoice ? sortedSizes[0] : UNIVERSAL_SIZE)
  const [quantity, setQuantity] = useState(1)

  const { addItem } = useCart()
  const { open: openCartDrawer } = useCartDrawer()
  const { showToast } = useToast()

  function handleSelectSize(e: React.MouseEvent, size: string) {
    e.preventDefault()
    e.stopPropagation()
    setSelectedSize(size)
  }

  // Mismo criterio que ProductCard.handleMouseLeave: cada hover arranca
  // limpio (talla/cantidad por defecto), para no dejar "pegada" una
  // elección de un hover anterior nunca agregada al carrito.
  function handleMouseLeave() {
    setShowOverlay(false)
    setSelectedSize(hasSizeChoice ? sortedSizes[0] : UNIVERSAL_SIZE)
    setQuantity(1)
  }

  function handleAddToCart(e: React.MouseEvent) {
    e.preventDefault()
    e.stopPropagation()

    if (!selectedSize) return

    addItem({
      productType: 'combo',
      productId: id,
      // Un Combo no tiene tabla de variantes: el propio id del combo hace
      // de variantId (ver types/cart.ts) — distintas tallas del mismo combo
      // quedan como líneas de carrito independientes gracias a que `size`
      // también forma parte de la identidad de la línea (ver isSameLine en
      // cart_utils.ts).
      variantId: id,
      name,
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
    <Link href={`/combos/${slug}`} className="block bg-white dark:bg-gray-900 rounded-2xl overflow-hidden">

      {/* Imagen */}
      <div
        className="relative w-full h-[420px] overflow-hidden"
        onMouseEnter={() => setShowOverlay(true)}
        onMouseLeave={handleMouseLeave}
      >

        <ProductCardImage image={image} secondaryImage={secondaryImage} alt={name} preload={preload} active={showOverlay} />

        {/* Selector de cantidad — esquina superior derecha, solo durante el
            hover de la tarjeta (mismo control que ProductCard/CapCard). */}
        {selectedSize && (
          <div
            className={`
              absolute top-3 right-3 z-20
              transition-opacity duration-200
              ${showOverlay ? 'opacity-100' : 'opacity-0 pointer-events-none'}
            `}
          >
            <ProductCardQuantityControl value={quantity} onChange={setQuantity} onAddToCart={handleAddToCart} />
          </div>
        )}

        {/* Panel bottom */}
        <div
          className={`
            absolute bottom-0 left-0 w-full p-5
            flex flex-col items-center
            transition-all duration-300
            ${showOverlay ? 'translate-y-0 opacity-100' : 'translate-y-full opacity-0'}
          `}
        >
          {/* Fondo glass */}
          <div className="absolute inset-0 bg-white/35 backdrop-blur-md" />

          {/* Contenido */}
          <div className="relative z-10 flex flex-col items-center">

            {/* Tallas — solo si el combo incluye camisetas (ver combo.sizes) */}
            {hasSizeChoice && (
              <div className="flex gap-2 mb-4">
                {sortedSizes.map((size) => (
                  <button
                    key={`size-${size}`}
                    type="button"
                    onClick={(e) => handleSelectSize(e, size)}
                    className={`
                      w-10 h-10 text-sm border transition
                      ${selectedSize === size
                        ? 'bg-black text-white border-black'
                        : 'bg-white/90 text-black border-gray-300 hover:bg-black hover:text-white'}
                    `}
                  >
                    {size}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={handleAddToCart}
              className="
                bg-white/90 text-black px-6 py-3 rounded-full
                flex items-center gap-2
                hover:bg-black hover:text-white transition
              "
            >
              <ShoppingCart size={16} />
              AGREGAR AL CARRITO
            </button>

          </div>
        </div>
      </div>

      {/* Info */}
      <div className="py-4 pl-[3px]">
        <h3 className="text-lg font-medium truncate">{name}</h3>
        <div className="mt-1 flex items-center justify-between gap-2">
          <span className="text-lg font-bold text-gray-800 dark:text-gray-200">
            ${price.toLocaleString('es-CO')}
          </span>
          <FavoriteButton productType="combo" productId={id} size={18} />
        </div>
      </div>

    </Link>
  )
}
