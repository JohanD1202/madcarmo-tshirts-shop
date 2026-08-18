'use client'

import { useState } from 'react'
import Link from 'next/link'
import ProductCardImage from './ProductCardImage'

type ComboCardProps = {
  slug: string
  image: string
  secondaryImage: string
  name: string
  reference: string
  price: number
  preload?: boolean
}

// Reducido de CapCard.tsx (ver ese archivo): sin selector de cantidad ni
// botón "Agregar al carrito" — Combos todavía no participa del carrito ni
// del checkout en este alcance (ver contexto en
// 20260829000000_combos.sql/lib/actions/admin_combos_actions.ts), así que
// la tarjeta es puramente informativa, un link a la ficha del Combo. Mismo
// layout/tamaño de imagen y tipografía que ProductCard/CapCard para que la
// grilla se vea consistente con el resto de la tienda — incluido el hover
// que muestra la imagen secundaria (ver ProductCardImage), aunque acá no
// hay panel de compra rápida que reutilice ese estado, así que el hover se
// gestiona con su propio useState local.
export default function ComboCard({ slug, image, secondaryImage, name, reference, price, preload = false }: ComboCardProps) {
  const [showOverlay, setShowOverlay] = useState(false)

  return (
    <Link href={`/combos/${slug}`} className="block bg-white dark:bg-gray-900 rounded-2xl overflow-hidden">
      <div
        className="relative w-full h-[420px] overflow-hidden"
        onMouseEnter={() => setShowOverlay(true)}
        onMouseLeave={() => setShowOverlay(false)}
      >
        <ProductCardImage image={image} secondaryImage={secondaryImage} alt={name} preload={preload} active={showOverlay} />
      </div>

      <div className="py-4 pl-[3px]">
        <h3 className="text-lg font-medium">{name}</h3>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">{reference}</p>
        <div className="mt-1">
          <span className="text-lg font-bold text-gray-800 dark:text-gray-200">
            ${price.toLocaleString('es-CO')}
          </span>
        </div>
      </div>
    </Link>
  )
}
