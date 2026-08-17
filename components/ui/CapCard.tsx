'use client'

import { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { ShoppingCart } from 'lucide-react'
import { useCart } from '@/contexts/CartContext'
import { useCartDrawer } from '@/contexts/CartDrawerContext'
import { useToast } from '@/contexts/ToastContext'
import { DEFAULT_VARIANT_STOCK } from '@/lib/cart/cart_constants'
import type { CapVariant } from '@/types/database'
import ProductCardQuantityControl from './ProductCardQuantityControl'

type CapCardProps = {
  id: string
  slug: string
  image: string
  name: string
  reference: string
  price: number
  // Color único y fijo de la gorra (ver Cap.color en types/database.ts) —
  // a diferencia de ProductCard, no hay selector: se muestra tal cual.
  color: string
  // Siempre exactamente una (creada por createCap en caps_service.ts) — sin
  // selector de talla: Gorras solo tiene la talla universal 'U'.
  variant: CapVariant
  preload?: boolean
}

// Reducido de ProductCard.tsx (ver ese archivo): sin selector de
// color/talla (una gorra tiene un único color y una única variante), sin
// promociones (computeDiscountedPrice no aplica a Gorras en este alcance,
// ver caps_service.ts) y sin FavoriteButton (favoritos es exclusivo de
// camisetas). Vive en components/ui/ igual que ProductCard, mismo criterio
// de ubicación (tarjeta de grilla de tienda).
export default function CapCard({ id, slug, image, name, reference, price, color, variant, preload = false }: CapCardProps) {
  const [showOverlay, setShowOverlay] = useState(false)
  const [quantity, setQuantity] = useState(1)

  const { addItem } = useCart()
  const { open: openCartDrawer } = useCartDrawer()
  const { showToast } = useToast()

  function handleMouseLeave() {
    setShowOverlay(false)
    setQuantity(1)
  }

  function handleAddToCart(e: React.MouseEvent) {
    e.preventDefault()
    e.stopPropagation()

    // Defensa en profundidad: el botón ya no se renderiza si la variante no
    // está disponible (ver más abajo), pero se mantiene la validación igual
    // que ProductCard.handleAddToCart.
    if (!variant.available) {
      showToast('Esta gorra no está disponible', 'error')
      return
    }

    addItem({
      productType: 'cap',
      productId: id,
      variantId: variant.id,
      name,
      reference,
      color,
      size: 'U',
      // Gorras no participa del sistema de promociones en este alcance: el
      // precio final es siempre el precio base, sin computeDiscountedPrice.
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
    <Link href={`/gorras/${slug}`} className="block bg-white dark:bg-gray-900 rounded-2xl overflow-hidden">

      {/* Imagen */}
      <div
        className="relative w-full h-[420px] overflow-hidden"
        onMouseEnter={() => setShowOverlay(true)}
        onMouseLeave={handleMouseLeave}
      >

        <Image
          src={image}
          alt={name}
          fill
          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
          quality={90}
          preload={preload}
          className={`
            object-cover
            transition-transform
            duration-500
            ${showOverlay ? 'scale-110' : 'scale-100'}
          `}
        />

        {/* Selector de cantidad — esquina superior derecha, solo durante el
            hover de la tarjeta (mismo control que ProductCard). Oculto si la
            única variante de esta gorra no está disponible. */}
        {variant.available && (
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
            {variant.available && (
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
            )}
          </div>
        </div>
      </div>

      {/* Info */}
      <div className="py-4 pl-[3px]">
        <h3 className="text-lg font-medium">{name}</h3>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">{color}</p>
        <div className="mt-1">
          <span className="text-lg font-bold text-gray-800 dark:text-gray-200">
            ${price.toLocaleString('es-CO')}
          </span>
        </div>
      </div>

    </Link>
  )
}
