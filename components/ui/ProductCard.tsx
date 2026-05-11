'use client'

import { useState } from 'react'
import Image from 'next/image'
import { ShoppingCart } from 'lucide-react'

type ProductCardProps = {
  image: string
  hoverImage: string
  name: string
  price: number
}

const sizes = ['S', 'M', 'L', 'XL', 'XXL']

export default function ProductCard({
  image,
  hoverImage,
  name,
  price,
}: ProductCardProps) {

  const [showOverlay, setShowOverlay] = useState(false)
  const [showHoverImage, setShowHoverImage] = useState(false)

  return (
    <div className="bg-white rounded-2xl overflow-hidden">

      {/* 🔥 Imagen */}
      <div
        className="relative w-full h-[420px] overflow-hidden"
        onMouseEnter={() => {
          setShowOverlay(true)
          setShowHoverImage(true)
        }}
        onMouseLeave={() => {
          setShowOverlay(false)
          setShowHoverImage(false)
        }}
      >

        {/* Imagen */}
        <Image
          src={showHoverImage ? hoverImage : image}
          alt={name}
          fill
          className="
            object-cover
            transition-all
            duration-500
          "
        />

        {/* 🔥 PANEL BOTTOM */}
        <div
          className={`
            absolute
            bottom-0
            left-0
            w-full
            p-5
            flex
            flex-col
            items-center
            transition-all
            duration-300

            ${showOverlay
              ? 'translate-y-0 opacity-100'
              : 'translate-y-full opacity-0'}
          `}
          onMouseEnter={() => setShowHoverImage(false)}
          onMouseLeave={() => setShowHoverImage(true)}
        >

          {/* Fondo glass */}
          <div
            className="
              absolute
              inset-0
              bg-white/35
              backdrop-blur-md
            "
          />

          {/* Contenido */}
          <div className="relative z-10 flex flex-col items-center">

            {/* Tallas */}
            <div className="flex gap-2 mb-4">

              {sizes.map((size) => (
                <button
                  key={size}
                  className="
                    w-10
                    h-10
                    bg-white/90
                    text-black
                    text-sm
                    border
                    border-gray-300
                    hover:bg-black
                    hover:text-white
                    transition
                  "
                >
                  {size}
                </button>
              ))}

            </div>

            {/* Botón */}
            <button
              className="
                bg-white/90
                text-black
                px-6
                py-3
                rounded-full
                flex
                items-center
                gap-2
                hover:bg-black
                hover:text-white
                transition
              "
            >
              <ShoppingCart size={16} />
              AGREGAR AL CARRITO
            </button>

          </div>
        </div>
      </div>

      {/* 🔥 Info */}
      <div className="py-4">

        <h3 className="text-lg font-medium">
          {name}
        </h3>

        <p className="text-gray-600 mt-1">
          ${price.toLocaleString('es-CO')}
        </p>

      </div>
    </div>
  )
}