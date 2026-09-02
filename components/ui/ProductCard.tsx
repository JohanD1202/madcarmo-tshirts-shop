'use client'

import { useRef, useState } from 'react'
import Link from 'next/link'
import { Plus, ShoppingCart } from 'lucide-react'
import { pickDefaultSize } from '@/lib/constants/size_order'
import { computeDiscountedPrice } from '@/lib/pricing/promotion_pricing'
import { useCart } from '@/contexts/CartContext'
import { useCartDrawer } from '@/contexts/CartDrawerContext'
import { useToast } from '@/contexts/ToastContext'
import { DEFAULT_VARIANT_STOCK } from '@/lib/cart/cart_constants'
import { computeQuantityMax, isVariantPurchasable } from '@/lib/stock/quantity_limit'
import { pickCardAvailableSizes } from '@/lib/tshirts/card_available_sizes'
import { useHoverCapable } from '@/lib/hooks/useHoverCapable'
import type { Promotion, TshirtVariant, VariantAvailability } from '@/types/database'
import PriceDisplay from './PriceDisplay'
import FavoriteButton from './FavoriteButton'
import ProductCardQuantityControl from './ProductCardQuantityControl'
import ProductCardImage from './ProductCardImage'
import MobileQuickAddSheet from './MobileQuickAddSheet'

type ProductCardProps = {
  id: string
  slug: string
  image: string
  secondaryImage: string
  name: string
  reference: string
  price: number
  // Ya vienen filtradas al color por defecto de esta tarjeta (ver
  // selectCardVariants en tshirts_repository_impl.ts) — la tarjeta no ofrece
  // selector de color, así que no necesita más que eso.
  variants: TshirtVariant[]
  promotions?: Promotion[]
  preload?: boolean
  // Corrección "límite de cantidad de camisetas" (mismo criterio que
  // CapCard.tsx): disponibilidad real por variante, resuelta server-side
  // por el llamador. undefined = no gestionada (comportamiento anterior,
  // disponibilidad ilimitada) — igual contrato que CapCard/
  // CapPurchasePanel/ProductPurchasePanel.
  availabilityByVariantId?: Map<string, VariantAvailability>
}

export default function ProductCard({
  id,
  slug,
  image,
  secondaryImage,
  name,
  reference,
  price,
  variants,
  promotions = [],
  preload = false,
  availabilityByVariantId,
}: ProductCardProps) {

  const [showOverlay, setShowOverlay] = useState(false)
  // En táctil no hay hover: el overlay/stepper de compra rápida (sm+) nunca
  // debe asomar por un tap (ver useHoverCapable). En celular (< sm) esos
  // paneles ya son `hidden`; el reemplazo táctil es el bottom sheet.
  const hoverCapable = useHoverCapable()
  // Bottom sheet de compra rápida en celular (sm:hidden) — reemplaza al
  // hover que no existe en táctil. Ver MobileQuickAddSheet.
  const [sheetOpen, setSheetOpen] = useState(false)

  // Tallas mostradas en el hover: SOLO las que realmente se pueden comprar
  // ahora mismo (ver pickCardAvailableSizes) — exclusivo del hover de la
  // tarjeta, el detalle de producto (ProductPurchasePanel.tsx) sigue
  // mostrando TODAS las tallas, agotadas incluidas, sin ningún cambio.
  const sizes = pickCardAvailableSizes(variants, availabilityByVariantId)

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

  // Disponibilidad de la variante actualmente seleccionada (misma
  // combinación de utilidades que CapCard.tsx — reutilizadas tal cual, sin
  // duplicar lógica). available=true de la variante misma sigue siendo
  // visibilidad de catálogo (mismo criterio de siempre); isVariantPurchasable
  // agrega el chequeo de stock real cuando hay disponibilidad gestionada.
  const selectedVariant = variants.find((v) => v.size === selectedSize) ?? null
  const selectedAvailability = selectedVariant ? availabilityByVariantId?.get(selectedVariant.id) : undefined
  const canPurchase = selectedVariant ? isVariantPurchasable(selectedVariant.available, selectedAvailability) : false
  const quantityMax = computeQuantityMax(selectedAvailability)

  // Recorta la cantidad ya elegida si, al cambiar de talla, la nueva
  // variante tiene menos stock disponible que la cantidad actual — nunca la
  // sube. Ajuste en el cuerpo del render, no en un useEffect (mismo patrón
  // que ProductPurchasePanel.tsx/app/carrito/page.tsx): React repinta con la
  // cantidad ya corregida antes de mostrar nada, así que el stepper nunca
  // llega a mostrar una cantidad que ya no es válida para la talla actual.
  const lastClampedVariantIdRef = useRef<string | null | undefined>(undefined)
  if (lastClampedVariantIdRef.current !== selectedVariant?.id) {
    lastClampedVariantIdRef.current = selectedVariant?.id ?? null
    if (selectedAvailability && quantity > selectedAvailability.available) {
      setQuantity(Math.max(selectedAvailability.available, 1))
    }
  }

  function handleSelectSize(e: React.MouseEvent, size: string) {
    e.preventDefault()
    e.stopPropagation()
    setSelectedSize(size)
  }

  // Cada nueva sesión de hover arranca con la talla por defecto (XS o el
  // primer fallback disponible) — evita que quede "pegada" una talla
  // elegida en un hover anterior y nunca agregada al carrito (ver
  // requisito "estado inicial de talla"). La CANTIDAD ya NO se reinicia
  // acá (ver requisito "cantidad persistente al quitar el hover"): sigue
  // viva mientras el usuario navega la página, y solo vuelve a 1 al
  // recargarla (estado de React, no persistido). El ref de clamp de más
  // abajo ya la ajusta sola si, al resetear la talla, la nueva variante
  // tiene menos stock que la cantidad que había quedado seleccionada.
  function handleMouseLeave() {
    setShowOverlay(false)
    setSelectedSize(pickDefaultSize(sizes))
  }

  // `e` es opcional: desde el hover llega el MouseEvent del botón (dentro
  // del <Link>, hay que frenar la navegación); desde el bottom sheet de
  // celular se llama sin evento. La lógica de agregado es EXACTAMENTE la
  // misma en ambos casos.
  function handleAddToCart(e?: React.MouseEvent) {
    e?.preventDefault()
    e?.stopPropagation()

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

    // Corrección "límite de cantidad de camisetas" (mismo criterio que
    // CapCard.tsx): no confiar únicamente en que el botón + ya esté
    // deshabilitado en el máximo — la cantidad final también se valida acá.
    if (!canPurchase) {
      showToast('Esta camiseta no está disponible', 'error')
      return
    }

    if (selectedAvailability && quantity > selectedAvailability.available) {
      showToast(`Solo quedan ${selectedAvailability.available} unidad(es) disponibles`, 'error')
      return
    }

    addItem({
      productType: 'tshirt',
      productId: id,
      variantId: variant.id,
      name,
      slug,
      reference,
      color: variant.color,
      size: variant.size,
      price: pricing.finalPrice,
      originalPrice: pricing.originalPrice,
      freeShipping: pricing.freeShipping,
      image,
      quantity,
      stock: selectedAvailability?.available ?? DEFAULT_VARIANT_STOCK,
      lowStock: selectedAvailability?.is_low_stock,
    })

    showToast(`${name} se agregó al carrito`)
    openCartDrawer()
    setQuantity(1)
  }

  return (
    <Link href={`/producto/${slug}`} className="block bg-white dark:bg-gray-900 rounded-2xl overflow-hidden">

      {/* Imagen — alto responsive: en celular (2 tarjetas por fila) baja a
          260px para conservar una proporción de retrato razonable; sm+
          (tablet/escritorio) mantiene los 420px de siempre. */}
      <div
        className="relative w-full h-[260px] sm:h-[420px] overflow-hidden"
        onMouseEnter={() => { if (hoverCapable) setShowOverlay(true) }}
        onMouseLeave={handleMouseLeave}
      >

        <ProductCardImage image={image} secondaryImage={secondaryImage} alt={name} preload={preload} active={showOverlay} />

        {/* Compra rápida en CELULAR — botón carrito+"+" en la esquina
            inferior derecha (sm:hidden). Abre el bottom sheet con las tallas
            y el botón AGREGAR AL CARRITO. En sm+ este botón no existe: ahí
            sigue funcionando el hover de siempre. */}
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

        {/* Selector de cantidad — esquina superior derecha, solo durante el
            hover de la tarjeta. Mismo timing (duration-200) que el propio
            control usa para expandirse, para que aparecer/desaparecer con
            la tarjeta se sienta parte del mismo gesto. */}
        {/* Oculto ÚNICAMENTE cuando ninguna variante de esta tarjeta está
            disponible (no hay talla que agregar, ver pickDefaultSize) — el
            hover en sí NUNCA se oculta por falta de stock de la talla
            seleccionada (requisito explícito: mantener siempre visibles los
            hovers de cantidad/agregar al carrito). La protección de stock
            real vive en max=quantityMax (el botón + se deshabilita solo al
            llegar al tope real, ver QuantitySelector.tsx) y en el guard
            dentro de handleAddToCart (bloquea agregar si no alcanza). */}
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

        {/* Panel bottom — hover de escritorio/tablet (oculto en celular, que
            usa el bottom sheet). */}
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

          {/* Tallas — solo las que tienen inventario (ver `sizes` más
              arriba). Si ninguna variante de esta tarjeta tiene inventario
              disponible, se muestra "Agotada" en su lugar, sin ninguna
              talla. */}
          {sizes.length > 0 ? (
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
          ) : (
            <p className="text-sm text-black mb-4">Agotada</p>
          )}

            {/* Botón — oculto ÚNICAMENTE si ninguna variante de esta
                tarjeta está disponible (no hay ninguna talla que agregar,
                ver pickDefaultSize); nunca se oculta por falta de stock de
                la talla seleccionada (mismo criterio que el stepper de
                arriba) — handleAddToCart bloquea el agregado si no alcanza
                el stock real. */}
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
          <FavoriteButton productType="tshirt" productId={id} size={18} />
        </div>
      </div>

      {sheetOpen && (
        <MobileQuickAddSheet
          open={sheetOpen}
          onClose={() => setSheetOpen(false)}
          productName={name}
          sizes={sizes.map((v) => ({ size: v.size, available: v.available }))}
          selectedSize={selectedSize}
          onSelectSize={setSelectedSize}
          onAddToCart={() => {
            handleAddToCart()
            setSheetOpen(false)
          }}
          canAdd={canPurchase}
          soldOut={sizes.length === 0}
        />
      )}

    </Link>
  )
}
