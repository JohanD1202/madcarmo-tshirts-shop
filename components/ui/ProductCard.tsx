'use client'

import { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { ShoppingCart } from 'lucide-react'
import { compareSizes } from '@/lib/constants/size_order'
import { computeDiscountedPrice } from '@/lib/pricing/promotion_pricing'
import { useCart } from '@/contexts/CartContext'
import { useCartDrawer } from '@/contexts/CartDrawerContext'
import { useToast } from '@/contexts/ToastContext'
import { DEFAULT_VARIANT_STOCK } from '@/lib/cart/cart_constants'
import type { Promotion, TshirtVariant } from '@/types/database'
import PriceDisplay from './PriceDisplay'
import FavoriteButton from './FavoriteButton'

type ProductCardProps = {
  id: string
  slug: string
  image: string
  name: string
  reference: string
  price: number
  // Ya vienen filtradas al color por defecto de esta tarjeta (ver
  // selectCardVariants en tshirts_repository_impl.ts) — la tarjeta no ofrece
  // selector de color, así que no necesita más que eso.
  variants: TshirtVariant[]
  promotions?: Promotion[]
  preload?: boolean
}

export default function ProductCard({
  id,
  slug,
  image,
  name,
  reference,
  price,
  variants,
  promotions = [],
  preload = false,
}: ProductCardProps) {

  const [showOverlay, setShowOverlay] = useState(false)
  const [selectedSize, setSelectedSize] = useState<string | null>(null)

  const { addItem } = useCart()
  const { open: openCartDrawer } = useCartDrawer()
  const { showToast } = useToast()

  const pricing = computeDiscountedPrice(price, promotions)

  const sizes = [...variants].sort((a, b) => compareSizes(a.size, b.size))

  function handleSelectSize(e: React.MouseEvent, size: string) {
    e.preventDefault()
    e.stopPropagation()
    setSelectedSize(size)
  }

  function handleAddToCart(e: React.MouseEvent) {
    e.preventDefault()
    e.stopPropagation()

    if (!selectedSize) {
      showToast('Selecciona una talla primero', 'error')
      return
    }

    const variant = variants.find((v) => v.size === selectedSize && v.available)
    if (!variant) {
      showToast('Esta talla no está disponible', 'error')
      return
    }

    addItem({
      tshirtId: id,
      variantId: variant.id,
      name,
      reference,
      color: variant.color,
      size: variant.size,
      price: pricing.finalPrice,
      originalPrice: pricing.originalPrice,
      freeShipping: pricing.freeShipping,
      image,
      quantity: 1,
      stock: DEFAULT_VARIANT_STOCK,
    })

    showToast(`${name} se agregó al carrito`)
    openCartDrawer()
  }

  return (
    <Link href={`/producto/${slug}`} className="block bg-white dark:bg-gray-900 rounded-2xl overflow-hidden">

      {/* Imagen */}
      <div
        className="relative w-full h-[420px] overflow-hidden"
        onMouseEnter={() => setShowOverlay(true)}
        onMouseLeave={() => setShowOverlay(false)}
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

          {/* Tallas */}
          <div className="flex gap-2 mb-4">
            {sizes.map((variant) => (
              <button
                key={`size-${variant.size}`}
                type="button"
                disabled={!variant.available}
                onClick={(e) => handleSelectSize(e, variant.size)}
                className={`
                  w-10 h-10 text-sm border transition
                  ${!variant.available
                    ? 'bg-white/50 text-gray-400 border-gray-200 cursor-not-allowed line-through'
                    : selectedSize === variant.size
                      ? 'bg-black text-white border-black'
                      : 'bg-white/90 text-black border-gray-300 hover:bg-black hover:text-white'}
                `}
              >
                {variant.size}
              </button>
            ))}
          </div>

            {/* Botón */}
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
        <h3 className="text-lg font-medium">{name}</h3>
        <div className="mt-1 flex items-center justify-between gap-2">
          <PriceDisplay pricing={pricing} />
          <FavoriteButton tshirtId={id} size={18} />
        </div>
      </div>

    </Link>
  )
}
