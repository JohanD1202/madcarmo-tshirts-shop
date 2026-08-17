'use client'

import { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { ShoppingCart } from 'lucide-react'
import { compareSizes, pickDefaultSize } from '@/lib/constants/size_order'
import { computeDiscountedPrice } from '@/lib/pricing/promotion_pricing'
import { useCart } from '@/contexts/CartContext'
import { useCartDrawer } from '@/contexts/CartDrawerContext'
import { useToast } from '@/contexts/ToastContext'
import { DEFAULT_VARIANT_STOCK } from '@/lib/cart/cart_constants'
import type { Promotion, TshirtVariant } from '@/types/database'
import PriceDisplay from './PriceDisplay'
import FavoriteButton from './FavoriteButton'
import ProductCardQuantityControl from './ProductCardQuantityControl'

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

  const sizes = [...variants].sort((a, b) => compareSizes(a.size, b.size))

  // Talla y cantidad por defecto (ver pickDefaultSize en size_order.ts):
  // computadas una sola vez a partir de las variantes de esta tarjeta —
  // `variants` no cambia durante la vida del componente, así que un
  // inicializador perezoso alcanza (mismo patrón que useState(() => ...)
  // en otros componentes de este proyecto).
  const [selectedSize, setSelectedSize] = useState<string | null>(() => pickDefaultSize(sizes))
  const [quantity, setQuantity] = useState(1)

  const { addItem } = useCart()
  const { open: openCartDrawer } = useCartDrawer()
  const { showToast } = useToast()

  const pricing = computeDiscountedPrice(price, promotions)

  function handleSelectSize(e: React.MouseEvent, size: string) {
    e.preventDefault()
    e.stopPropagation()
    setSelectedSize(size)
  }

  // Cada nueva sesión de hover arranca limpia: talla por defecto (XS o el
  // primer fallback disponible) y cantidad 1 — evita que quede "pegada" una
  // talla/cantidad elegida en un hover anterior y nunca agregada al
  // carrito (ver requisito "estado inicial de talla/cantidad").
  function handleMouseLeave() {
    setShowOverlay(false)
    setSelectedSize(pickDefaultSize(sizes))
    setQuantity(1)
  }

  function handleAddToCart(e: React.MouseEvent) {
    e.preventDefault()
    e.stopPropagation()

    // La UI ya garantiza una talla válida por defecto (ver pickDefaultSize):
    // esto solo puede ser null si NINGUNA variante de esta tarjeta está
    // disponible, caso en el que el botón de abajo ni siquiera se
    // renderiza — no hace falta un toast de error acá (ver requisito
    // "eliminar el flujo de error por no seleccionar talla").
    if (!selectedSize) return

    // Defensa en profundidad (la capa de UI ya garantiza que selectedSize
    // sea una talla realmente disponible, pero no se elimina esta
    // validación — ver requisito "mantén las validaciones de seguridad
    // necesarias").
    const variant = variants.find((v) => v.size === selectedSize && v.available)
    if (!variant) {
      showToast('Esta talla no está disponible', 'error')
      return
    }

    addItem({
      productType: 'tshirt',
      productId: id,
      variantId: variant.id,
      name,
      reference,
      color: variant.color,
      size: variant.size,
      price: pricing.finalPrice,
      originalPrice: pricing.originalPrice,
      freeShipping: pricing.freeShipping,
      image,
      quantity,
      stock: DEFAULT_VARIANT_STOCK,
    })

    showToast(`${name} se agregó al carrito`)
    openCartDrawer()
    setQuantity(1)
  }

  return (
    <Link href={`/producto/${slug}`} className="block bg-white dark:bg-gray-900 rounded-2xl overflow-hidden">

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
            hover de la tarjeta. Mismo timing (duration-200) que el propio
            control usa para expandirse, para que aparecer/desaparecer con
            la tarjeta se sienta parte del mismo gesto. */}
        {/* Oculto cuando ninguna variante de esta tarjeta está disponible
            (no hay talla que agregar, ver pickDefaultSize) — mismo criterio
            que el botón "AGREGAR AL CARRITO" del panel inferior. */}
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

            {/* Botón — oculto si ninguna variante de esta tarjeta está
                disponible (no hay ninguna talla que agregar, ver
                pickDefaultSize). */}
            {selectedSize && (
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
        <div className="mt-1 flex items-center justify-between gap-2">
          <PriceDisplay pricing={pricing} />
          <FavoriteButton tshirtId={id} size={18} />
        </div>
      </div>

    </Link>
  )
}
