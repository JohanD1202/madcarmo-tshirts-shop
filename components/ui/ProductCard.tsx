'use client'

import { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { ShoppingCart } from 'lucide-react'
import { compareSizes } from '@/lib/constants/size_order'
import { computeDiscountedPrice } from '@/lib/pricing/promotion_pricing'
import type { Promotion } from '@/types/database'
import PriceDisplay from './PriceDisplay'

type ProductCardProps = {
  slug: string
  image: string
  name: string
  price: number
  variants: {size: string; available: boolean}[]
  promotions?: Promotion[]
}

export default function ProductCard({
  slug,
  image,
  name,
  price,
  variants,
  promotions = [],
}: ProductCardProps) {

  const [showOverlay, setShowOverlay] = useState(false)
  const pricing = computeDiscountedPrice(price, promotions)

  const sizes = Array.from(
    variants.reduce((map, variant) => {
      map.set(variant.size, (map.get(variant.size) ?? false) || variant.available)
      return map
    }, new Map<string, boolean>())
  ).sort(([a], [b]) => compareSizes(a, b))

  return (
    <Link href={`/producto/${slug}`} className="block bg-white rounded-2xl overflow-hidden">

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
            {sizes.map(([size, available]) => (
              <button
                key={`size-${size}`}
                type="button"
                disabled={!available}
                className={`
                  w-10 h-10 text-sm border transition
                  ${available
                    ? 'bg-white/90 text-black border-gray-300 hover:bg-black hover:text-white'
                    : 'bg-white/50 text-gray-400 border-gray-200 cursor-not-allowed line-through'}
                `}
              >
                {size}
              </button>
            ))}
          </div>

            {/* Botón */}
            <button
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
      <div className="py-4">
        <h3 className="text-lg font-medium">{name}</h3>
        <div className="mt-1">
          <PriceDisplay pricing={pricing} />
        </div>
      </div>

    </Link>
  )
}