'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Plus, ShoppingCart } from 'lucide-react'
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
import { useHoverCapable } from '@/lib/hooks/useHoverCapable'
import type { ComboAvailability, Promotion, Size } from '@/types/database'
import PriceDisplay from './PriceDisplay'
import FavoriteButton from './FavoriteButton'
import ProductCardQuantityControl from './ProductCardQuantityControl'
import ProductCardImage from './ProductCardImage'
import MobileQuickAddSheet from './MobileQuickAddSheet'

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
  // Ver useHoverCapable: en táctil el overlay de compra rápida no debe
  // asomar por un tap.
  const hoverCapable = useHoverCapable()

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
  // Bottom sheet de compra rápida en celular (sm:hidden) — ver
  // MobileQuickAddSheet.
  const [sheetOpen, setSheetOpen] = useState(false)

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
  // `e` opcional: desde el hover llega el MouseEvent (dentro del <Link>, hay
  // que frenar la navegación); desde el bottom sheet de celular se llama sin
  // evento. El recorte de cantidad por stock de la nueva talla es idéntico.
  function handleSelectSize(e: React.MouseEvent | undefined, size: string) {
    e?.preventDefault()
    e?.stopPropagation()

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

  // `e` opcional: hover pasa el MouseEvent, el bottom sheet de celular llama
  // sin evento. Misma lógica de agregado en ambos casos.
  function handleAddToCart(e?: React.MouseEvent) {
    e?.preventDefault()
    e?.stopPropagation()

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

      {/* Imagen — alto responsive (ver ProductCard): 260px en celular,
          420px en sm+. */}
      <div
        className="relative w-full h-[260px] sm:h-[420px] overflow-hidden"
        onMouseEnter={() => { if (hoverCapable) setShowOverlay(true) }}
        onMouseLeave={handleMouseLeave}
      >

        <ProductCardImage image={image} secondaryImage={secondaryImage} alt={name} preload={preload} active={showOverlay} />

        {/* Compra rápida en CELULAR — botón carrito+"+" (sm:hidden). Abre el
            bottom sheet con las tallas del combo y el botón AGREGAR AL
            CARRITO. Solo cuando hay alguna talla ofrecible. */}
        {selectedSize && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault()
              e.stopPropagation()
              setSheetOpen(true)
            }}
            aria-label={`Agregar ${name} al carrito`}
            className="sm:hidden absolute bottom-2 right-2 z-20 flex h-9 w-9 items-center justify-center rounded-full bg-white/95 text-black shadow-md ring-1 ring-black/10 backdrop-blur-sm transition active:scale-95 dark:bg-gray-900/95 dark:text-white dark:ring-white/15"
          >
            <span className="relative flex items-center justify-center">
              <ShoppingCart size={16} />
              <Plus
                size={9}
                strokeWidth={3}
                className="absolute -right-1.5 -top-1.5 rounded-full bg-black text-white dark:bg-white dark:text-black"
              />
            </span>
          </button>
        )}

        {/* Selector de cantidad — esquina superior derecha, solo durante el
            hover de la tarjeta. Oculto en celular (usa el bottom sheet) y si
            ninguna talla de este combo está disponible. */}
        {selectedSize && (
          <div
            className={`
              hidden sm:block
              absolute top-3 right-3 z-20
              transition-opacity duration-200
              ${showOverlay || quantity > 1 ? 'opacity-100' : 'opacity-0 pointer-events-none'}
            `}
          >
            <ProductCardQuantityControl value={quantity} onChange={setQuantity} onAddToCart={handleAddToCart} max={quantityMax} />
          </div>
        )}

        {/* Panel bottom — hover de escritorio/tablet (oculto en celular). */}
        <div
          className={`
            hidden sm:flex
            absolute bottom-0 left-0 w-full p-5
            flex-col items-center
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
        <h3 className="text-base sm:text-lg font-medium truncate">{name}</h3>
        <div className="mt-1 flex items-center justify-between gap-2">
          <PriceDisplay pricing={pricing} />
          <FavoriteButton productType="combo" productId={id} size={18} />
        </div>
      </div>

      {sheetOpen && (
        <MobileQuickAddSheet
          open={sheetOpen}
          onClose={() => setSheetOpen(false)}
          productName={name}
          sizes={
            hasSizeChoice
              ? sortedSizes.map((size) => ({
                  size,
                  available: availability ? isComboSizeAvailable(availability, size) : false,
                }))
              : []
          }
          selectedSize={selectedSize}
          onSelectSize={(size) => handleSelectSize(undefined, size)}
          onAddToCart={() => {
            handleAddToCart()
            setSheetOpen(false)
          }}
          canAdd={canPurchase}
          soldOut={!selectedSize}
        />
      )}

    </Link>
  )
}
