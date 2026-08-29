'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ShoppingCart } from 'lucide-react'
import { compareSizes } from '@/lib/constants/size_order'
import { useCart } from '@/contexts/CartContext'
import { useCartDrawer } from '@/contexts/CartDrawerContext'
import { useToast } from '@/contexts/ToastContext'
import { DEFAULT_VARIANT_STOCK } from '@/lib/cart/cart_constants'
import { computeQuantityMax, isVariantPurchasable } from '@/lib/stock/quantity_limit'
import {
  comboAvailabilityForQuantityMax,
  isComboSizeAvailable,
  pickDefaultAvailableComboSize,
} from '@/lib/combos/combo_stock_status'
import { computeDiscountedPrice } from '@/lib/pricing/promotion_pricing'
import type { ComboAvailability, Promotion, Size } from '@/types/database'
import PriceDisplay from './PriceDisplay'
import FavoriteButton from './FavoriteButton'
import ProductCardQuantityControl from './ProductCardQuantityControl'
import ProductCardImage from './ProductCardImage'

type ComboCardProps = {
  id: string
  slug: string
  image: string
  secondaryImage: string
  name: string
  reference: string
  price: number
  // Tallas planas del combo (aplican a todas las camisetas incluidas) — la
  // disponibilidad REAL de cada una viene de `availability` (ver abajo), no
  // de este arreglo: `sizes` solo dice cuáles existen, nunca cuáles tienen
  // stock.
  sizes: Size[]
  // Promociones vigentes de ESTE combo (targets combo_id directos, ver
  // getActivePromotionsForCombos) — mismo contrato que CapCard.promotions.
  // Combos solo recibe targeting directo: sin herencia ni bandera "todas".
  // Sin promoción vigente, computeDiscountedPrice deja finalPrice === price.
  promotions?: Promotion[]
  preload?: boolean
  // Disponibilidad dinámica de ESTE combo, ya resuelta EN LOTE server-side
  // por el llamador (ver ComboGrid.tsx -> getComboAvailability, una sola
  // consulta para todos los combos visibles, nunca una por tarjeta) — una
  // fila por cada talla de `sizes` (o el sentinel universal si el combo no
  // incluye camisetas). Mismo dato que ya usa ComboPurchasePanel.tsx en el
  // detalle, misma fuente de verdad (get_combo_availability).
  //
  // IMPORTANTE — contrato DISTINTO al de ProductCard/CapCard: en esos
  // componentes `undefined` significa "variante no gestionada" = stock
  // ilimitado. Acá `undefined` significa "la consulta en lote no devolvió
  // NADA para este combo" (falló, o el id no vino en el resultado) y
  // SIEMPRE se trata como agotado — ver lib/combos/combo_stock_status.ts
  // (pickDefaultAvailableComboSize/isComboSizeAvailable ya aplican este
  // criterio). Un Combo nunca debe mostrarse comprable por falta de datos
  // reales.
  availability?: Map<string, ComboAvailability>
}

// Calcado de ProductCard.tsx (ver ese archivo para el razonamiento
// detallado de cada pieza): mismo ProductCardImage/ProductCardQuantityControl/
// panel inferior con tallas + botón "AGREGAR AL CARRITO", mismo
// FavoriteButton junto al precio (ver FavoriteButton.tsx/
// FavoritesContext.tsx: Favoritos soporta los tres tipos de producto).
// Difiere en que un Combo no tiene color (no hay ColorSelector ni selección
// de color en addItem — el color de cada camiseta lo fija el Admin, es
// interno) y en que la disponibilidad es por combo+talla (no por variante),
// resuelta por `availability` en vez de `variant.available`. Sin referencia
// en la Info (ver requisito "quitar completamente la referencia") — a
// diferencia de ProductCard, que no la mostraba de todos modos.
export default function ComboCard({
  id,
  slug,
  image,
  secondaryImage,
  name,
  reference,
  price,
  sizes,
  promotions = [],
  preload = false,
  availability,
}: ComboCardProps) {
  const [showOverlay, setShowOverlay] = useState(false)

  // Mismo cálculo que CapCard/ProductCard: precio con promoción vigente
  // resuelto por el motor único (computeDiscountedPrice) — nunca una fórmula
  // paralela para Combos.
  const pricing = computeDiscountedPrice(price, promotions)

  const sortedSizes = [...sizes].sort(compareSizes)
  const hasSizeChoice = sortedSizes.length > 0

  // Nunca preselecciona una talla agotada, ni cuando no hay datos de
  // disponibilidad (ver contrato de la prop `availability` arriba) — si
  // devuelve null, no hay ninguna talla que ofrecer para agregar al
  // carrito desde la tarjeta (mismo criterio que pickDefaultSize en
  // ProductCard.tsx cuando ninguna variante está disponible).
  const [selectedSize, setSelectedSize] = useState<string | null>(() => pickDefaultAvailableComboSize(sizes, availability))
  const [quantity, setQuantity] = useState(1)

  const { addItem } = useCart()
  const { open: openCartDrawer } = useCartDrawer()
  const { showToast } = useToast()

  const selectedAvailability = selectedSize ? availability?.get(selectedSize) : undefined
  const canPurchase = selectedSize ? isVariantPurchasable(true, selectedAvailability) : false
  const quantityMax = computeQuantityMax(comboAvailabilityForQuantityMax(selectedAvailability))

  // Cambia la talla y, en el mismo evento, recorta la cantidad ya elegida
  // si supera el stock de la nueva talla — nunca la sube. Se hace dentro
  // del propio handler de click (no en un useEffect ni leyendo un ref
  // durante el render, ver mismo criterio en ComboPurchasePanel.tsx: evita
  // el patrón que dispara la regla react-hooks/refs).
  function handleSelectSize(e: React.MouseEvent, size: string) {
    e.preventDefault()
    e.stopPropagation()

    setSelectedSize(size)

    const nextAvailability = availability?.get(size)
    const nextMax = comboAvailabilityForQuantityMax(nextAvailability)
    if (nextMax && quantity > nextMax.available) {
      setQuantity(Math.max(nextMax.available, 1))
    }
  }

  // Mismo criterio que ProductCard.handleMouseLeave: cada hover arranca con
  // la talla por defecto, para no dejar "pegada" una talla elegida en un
  // hover anterior y nunca agregada al carrito. La CANTIDAD ya NO se
  // reinicia acá (ver requisito "cantidad persistente al quitar el
  // hover") — pero como la talla SÍ puede cambiar acá (vuelve a la
  // default), se recorta en el mismo evento si la nueva talla tiene menos
  // stock que la cantidad que había quedado seleccionada — mismo clamp
  // inline que ya usa handleSelectSize, nunca un ref leído durante el
  // render (ver ese comentario, mismo motivo: evita la regla
  // react-hooks/refs).
  function handleMouseLeave() {
    setShowOverlay(false)

    const nextSize = pickDefaultAvailableComboSize(sizes, availability)
    setSelectedSize(nextSize)

    const nextAvailability = nextSize ? availability?.get(nextSize) : undefined
    const nextMax = comboAvailabilityForQuantityMax(nextAvailability)
    if (nextMax && quantity > nextMax.available) {
      setQuantity(Math.max(nextMax.available, 1))
    }
  }

  function handleAddToCart(e: React.MouseEvent) {
    e.preventDefault()
    e.stopPropagation()

    // La UI ya garantiza una talla válida por defecto (pickDefaultAvailableComboSize)
    // y deshabilita las agotadas — esto solo puede fallar si NINGUNA talla
    // está disponible o no hay datos, caso en el que los controles ni
    // siquiera se renderizan (ver más abajo). Defensa en profundidad
    // igual que ProductCard.tsx: no confiar únicamente en que la UI ya lo
    // impida.
    if (!selectedSize || !canPurchase) return

    if (selectedAvailability && selectedAvailability.available !== null && quantity > selectedAvailability.available) {
      showToast(`Solo quedan ${selectedAvailability.available} unidad(es) disponibles`, 'error')
      return
    }

    addItem({
      productType: 'combo',
      productId: id,
      // Un Combo no tiene tabla de variantes: el propio id del combo hace
      // de variantId (ver types/cart.ts) — distintas tallas del mismo combo
      // quedan como líneas de carrito independientes gracias a que `size`
      // también forma parte de la identidad de la línea (ver isSameLine en
      // cart_utils.ts). El color de cada camiseta del combo es interno
      // (combo_tshirt_items.color, fijado por el Admin) — nunca viaja acá.
      variantId: id,
      name,
      slug,
      reference,
      color: '',
      size: selectedSize as Size,
      price: pricing.finalPrice,
      originalPrice: pricing.originalPrice,
      freeShipping: pricing.freeShipping,
      image,
      quantity,
      // available=null ("sin límite conocido", componente no gestionado
      // todavía) es el único caso legítimo que cae a DEFAULT_VARIANT_STOCK
      // — nunca ocurre cuando no hay datos de disponibilidad en absoluto
      // (ese caso ya bloqueó canPurchase/selectedSize más arriba).
      stock: selectedAvailability?.available ?? DEFAULT_VARIANT_STOCK,
      lowStock: selectedAvailability?.is_low_stock,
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
            hover de la tarjeta (mismo control que ProductCard/CapCard).
            Oculto si ninguna talla de este combo está disponible (agotado
            o sin datos de disponibilidad) — mismo criterio que ProductCard:
            el hover en sí nunca se oculta por falta de stock de la talla
            YA seleccionada, solo cuando no hay ninguna talla que ofrecer. */}
        {selectedSize && (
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

            {/* Tallas — solo si el combo incluye camisetas (ver combo.sizes).
                Una talla agotada (o sin datos de disponibilidad) aparece
                deshabilitada, mismo tratamiento visual que ProductCard. */}
            {hasSizeChoice && (
              <div className="flex gap-2 mb-4">
                {sortedSizes.map((size) => {
                  const sizeAvailable = availability ? isComboSizeAvailable(availability, size) : false
                  return (
                    <button
                      key={`size-${size}`}
                      type="button"
                      disabled={!sizeAvailable}
                      onClick={(e) => handleSelectSize(e, size)}
                      className={`
                        w-10 h-10 text-sm border transition
                        ${!sizeAvailable
                          ? 'bg-white/50 text-gray-400 border-gray-200 cursor-not-allowed line-through'
                          : selectedSize === size
                            ? 'bg-black text-white border-black'
                            : 'bg-white/90 text-black border-gray-300 hover:bg-black hover:text-white'}
                      `}
                    >
                      {size}
                    </button>
                  )
                })}
              </div>
            )}

            {/* Botón — oculto ÚNICAMENTE si ninguna talla de este combo
                está disponible (agotado, o sin datos de disponibilidad) —
                mismo criterio que ProductCard: handleAddToCart además
                bloquea el agregado como defensa en profundidad. */}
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
        <h3 className="text-lg font-medium truncate">{name}</h3>
        <div className="mt-1 flex items-center justify-between gap-2">
          <PriceDisplay pricing={pricing} />
          <FavoriteButton productType="combo" productId={id} size={18} />
        </div>
      </div>

    </Link>
  )
}
