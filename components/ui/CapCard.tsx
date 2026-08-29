'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ShoppingCart } from 'lucide-react'
import { useCart } from '@/contexts/CartContext'
import { useCartDrawer } from '@/contexts/CartDrawerContext'
import { useToast } from '@/contexts/ToastContext'
import { DEFAULT_VARIANT_STOCK } from '@/lib/cart/cart_constants'
import { computeQuantityMax, isVariantPurchasable } from '@/lib/stock/quantity_limit'
import { computeDiscountedPrice } from '@/lib/pricing/promotion_pricing'
import type { CapVariant, Promotion, VariantAvailability } from '@/types/database'
import PriceDisplay from './PriceDisplay'
import FavoriteButton from './FavoriteButton'
import ProductCardQuantityControl from './ProductCardQuantityControl'
import ProductCardImage from './ProductCardImage'

type CapCardProps = {
  id: string
  slug: string
  image: string
  secondaryImage: string
  name: string
  reference: string
  price: number
  // Color único y fijo de la gorra (ver Cap.color en types/database.ts) —
  // a diferencia de ProductCard, no hay selector: se muestra tal cual.
  color: string
  // Siempre exactamente una (creada por createCap en caps_service.ts) — sin
  // selector de talla: Gorras solo tiene la talla universal 'U'.
  variant: CapVariant
  // Promociones vigentes de esta gorra (targets cap_id + applies_to_all_caps,
  // ver getActivePromotionsForCaps) — mismo contrato que ProductCard.promotions.
  promotions?: Promotion[]
  preload?: boolean
  // Fase 4A (corrección "límite de cantidad de gorras"): disponibilidad
  // real de `variant`, resuelta server-side por el llamador (ver
  // CapGrid.tsx). undefined = no gestionada (comportamiento anterior,
  // disponibilidad ilimitada) — mismo contrato que en CapPurchasePanel.
  availability?: VariantAvailability
}

// Reducido de ProductCard.tsx (ver ese archivo): sin selector de
// color/talla (una gorra tiene un único color y una única variante) y sin
// promociones (computeDiscountedPrice no aplica a Gorras en este alcance,
// ver caps_service.ts). El corazón de Favoritos SÍ se reutiliza tal cual
// (mismo componente/posición que ProductCard, ver FavoriteButton.tsx) —
// Favoritos ya no es exclusivo de camisetas (ver FavoritesContext.tsx).
// Vive en components/ui/ igual que ProductCard, mismo criterio de ubicación
// (tarjeta de grilla de tienda). Info reducida a nombre + precio, sin
// color (ver requisito "exactamente como las Cards de Camisetas") — el
// color sigue disponible en el selector del detalle (CapPurchasePanel).
//
// Stock (Fase 4A): el stepper de cantidad del hover ahora respeta
// available = on_hand - reserved, igual que CapPurchasePanel/
// ProductPurchasePanel — antes de esta corrección quedaba topado en 999
// (el default de QuantitySelector) sin importar el stock real, permitiendo
// agregar al carrito más unidades de las disponibles directo desde el
// catálogo. La tarjeta entera se oculta el botón de compra (igual que ya
// hacía con variant.available=false) cuando la variante está agotada.
export default function CapCard({ id, slug, image, secondaryImage, name, reference, price, color, variant, promotions = [], preload = false, availability }: CapCardProps) {
  const [showOverlay, setShowOverlay] = useState(false)
  const [quantity, setQuantity] = useState(1)

  const pricing = computeDiscountedPrice(price, promotions)

  const { addItem } = useCart()
  const { open: openCartDrawer } = useCartDrawer()
  const { showToast } = useToast()

  const canPurchase = isVariantPurchasable(variant.available, availability)
  const quantityMax = computeQuantityMax(availability)

  // La cantidad ya NO se reinicia acá (ver requisito "cantidad persistente
  // al quitar el hover") — sigue viva mientras el usuario navega la
  // página, y solo vuelve a 1 al recargarla.
  function handleMouseLeave() {
    setShowOverlay(false)
  }

  function handleAddToCart(e: React.MouseEvent) {
    e.preventDefault()
    e.stopPropagation()

    // El botón sigue visible aunque la gorra esté sin stock real (ver
    // requisito "no ocultar los hovers") — este chequeo es lo que
    // efectivamente bloquea el agregado en ese caso, igual que
    // ProductCard.handleAddToCart. La protección REAL (nunca confiar solo
    // en el frontend) sigue siendo prepare_wompi_payment en el checkout —
    // esto es únicamente UX.
    if (!canPurchase) {
      showToast('Esta gorra no está disponible', 'error')
      return
    }

    if (availability && quantity > availability.available) {
      showToast(`Solo quedan ${availability.available} unidad(es) disponibles`, 'error')
      return
    }

    addItem({
      productType: 'cap',
      productId: id,
      variantId: variant.id,
      name,
      slug,
      reference,
      color,
      size: 'U',
      price: pricing.finalPrice,
      originalPrice: pricing.originalPrice,
      freeShipping: pricing.freeShipping,
      image,
      quantity,
      stock: availability?.available ?? DEFAULT_VARIANT_STOCK,
      lowStock: availability?.is_low_stock,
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

        <ProductCardImage image={image} secondaryImage={secondaryImage} alt={name} preload={preload} active={showOverlay} />

        {/* Selector de cantidad — esquina superior derecha, solo durante el
            hover de la tarjeta (mismo control que ProductCard). Oculto si la
            única variante de esta gorra no está visible en catálogo
            (variant.available) O no tiene inventario disponible ahora mismo
            (canPurchase, ver isVariantPurchasable) — mismo criterio de
            inventario que ahora aplica el hover de camisetas (ver
            ProductCard.tsx), adaptado a que Gorras solo tiene una variante
            en vez de un selector de talla: sin talla que ocultar/mostrar,
            se oculta directamente el control cuando esa única variante está
            agotada (ver el indicador "Agotada" en el panel inferior). */}
        {variant.available && canPurchase && (
          <div
            className={`
              absolute top-3 right-3 z-20
              transition-opacity duration-200
              ${showOverlay || quantity > 1 ? 'opacity-100' : 'opacity-0 pointer-events-none'}
            `}
          >
            <ProductCardQuantityControl value={quantity} onChange={setQuantity} onAddToCart={handleAddToCart} max={quantityMax} />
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
            {/* Oculto por completo si la variante no está visible en
                catálogo (igual que siempre); si está visible pero sin
                inventario disponible ahora mismo, muestra "Agotada" en vez
                del botón — mismo criterio que la fila de tallas de
                ProductCard.tsx cuando ninguna talla tiene stock. */}
            {variant.available && (
              canPurchase ? (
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
              ) : (
                <p className="text-sm text-black">Agotada</p>
              )
            )}
          </div>
        </div>
      </div>

      {/* Info */}
      <div className="py-4 pl-[3px]">
        <h3 className="text-lg font-medium truncate">{name}</h3>
        <div className="mt-1 flex items-center justify-between gap-2">
          <PriceDisplay pricing={pricing} />
          <FavoriteButton productType="cap" productId={id} size={18} />
        </div>
      </div>

    </Link>
  )
}
