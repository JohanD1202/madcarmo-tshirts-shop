'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter, usePathname, useSearchParams } from 'next/navigation'
import { ShoppingCart, CheckCircle2 } from 'lucide-react'
import type { ComboAvailability, Size } from '@/types/database'
import { DEFAULT_VARIANT_STOCK } from '@/lib/cart/cart_constants'
import { LOW_STOCK_BAR_MAX } from '@/lib/constants/stock_display'
import { computeQuantityMax, isVariantPurchasable } from '@/lib/stock/quantity_limit'
import { UNIVERSAL_COMBO_SIZE, isComboFullyOutOfStock, isComboSizeAvailable } from '@/lib/combos/combo_stock_status'
import { pushViewItem } from '@/lib/analytics/ga4_dataclayer'
import { useCart } from '@/contexts/CartContext'
import { useCartDrawer } from '@/contexts/CartDrawerContext'
import { useToast } from '@/contexts/ToastContext'
import { useFavorites } from '@/contexts/FavoritesContext'
import FormAlert from '@/components/admin/FormAlert'
import SizeSelector from '@/components/ui/SizeSelector'
import FavoriteButton from '@/components/ui/FavoriteButton'
import QuantitySelector from '@/components/tshirts/QuantitySelector'

type ComboPurchasePanelProps = {
  comboId: string
  slug: string
  name: string
  reference: string
  // price = precio final ya con la promoción vigente aplicada (mismo criterio
  // que CapPurchasePanel.price). originalPrice y freeShipping vienen del mismo
  // computeDiscountedPrice server-side (ver app/combos/[slug]/page.tsx) — sin
  // promoción vigente, originalPrice === price y freeShipping === false.
  price: number
  originalPrice: number
  freeShipping: boolean
  image: string
  // combo.sizes — vacío si el combo no incluye ninguna camiseta (ver
  // comentario de Combo.sizes en types/database.ts).
  sizes: Size[]
  // Disponibilidad dinámica ya resuelta server-side (ver
  // app/combos/[slug]/page.tsx -> getComboAvailability): una fila por cada
  // talla de `sizes` (o una única fila con size=UNIVERSAL_COMBO_SIZE si el
  // combo no incluye camisetas) — un Combo nunca tiene inventario propio,
  // esto ya viene derivado del stock real de sus componentes (camiseta
  // fijada por color+talla, gorra vía su variante). `available: null` en
  // una fila significa "sin límite conocido" (ningún componente gestionado
  // todavía), nunca se trata como agotado.
  availability: ComboAvailability[]
}

// Reducido de components/caps/CapPurchasePanel.tsx (ver ese archivo): sin
// ColorSelector (un Combo no tiene color seleccionable por el cliente — el
// color de cada camiseta lo fija el Admin en combo_tshirt_items.color, es
// una propiedad interna del Combo, nunca una elección del comprador). A
// diferencia de Gorras, la talla SÍ es elegible cuando el combo trae más de
// una (mismo SizeSelector que ProductPurchasePanel, selección única) —
// cuando `sizes` viene vacío (combo sin camisetas) se usa el mismo sentinel
// UNIVERSAL_COMBO_SIZE que ComboCard, sin selector visible, igual criterio
// que CapPurchasePanel. FavoriteButton SÍ se reutiliza tal cual (mismo
// componente/posición/flujo de "recordar" tras login que
// ProductPurchasePanel/CapPurchasePanel).
export default function ComboPurchasePanel({ comboId, slug, name, reference, price, originalPrice, freeShipping, image, sizes, availability }: ComboPurchasePanelProps) {
  const hasSizeChoice = sizes.length > 0

  const availabilityBySize = useMemo(
    () => new Map<string, ComboAvailability>(availability.map((a) => [a.size, a])),
    [availability]
  )
  // Ver lib/combos/combo_stock_status.ts para el criterio completo
  // (extraído para poder probarse sin renderizar el componente).
  const comboFullyOutOfStock = isComboFullyOutOfStock(sizes, availabilityBySize)

  const [selectedSize, setSelectedSize] = useState<string | null>(hasSizeChoice ? null : UNIVERSAL_COMBO_SIZE)
  const [quantity, setQuantity] = useState(1)
  const [error, setError] = useState<string | null>(null)

  const { addItem } = useCart()
  const { open: openCartDrawer } = useCartDrawer()
  const { showToast } = useToast()
  const { isAuthenticated, addFavorite } = useFavorites()
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const favoriteParamProcessed = useRef(false)
  const viewItemFiredRef = useRef(false)

  // view_item (medición GA4) — una sola vez al montar la ficha. Sin
  // item_variant: un Combo no tiene color, y su talla (cuando aplica)
  // todavía no está elegida en este punto (hasSizeChoice) — nunca se
  // inventa acá, igual criterio que ProductPurchasePanel.
  useEffect(() => {
    if (viewItemFiredRef.current) return
    viewItemFiredRef.current = true
    pushViewItem({ item_id: reference || comboId, item_name: name, item_category: 'combo', price })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- debe correr una sola vez, al montar esta ficha (ver viewItemFiredRef).
  }, [])

  // Mismo flujo "usuario no autenticado → se autentica" que
  // ProductPurchasePanel.tsx/CapPurchasePanel.tsx (ver esos archivos para el
  // razonamiento detallado): al volver de /login o /registro con
  // ?favorite=<comboId>, se guarda el favorito automáticamente una sola vez
  // y se limpia el query param.
  useEffect(() => {
    const favoriteParam = searchParams.get('favorite')
    if (!favoriteParam || favoriteParam !== comboId) return
    if (!isAuthenticated || favoriteParamProcessed.current) return

    favoriteParamProcessed.current = true
    addFavorite('combo', comboId)

    const params = new URLSearchParams(searchParams.toString())
    params.delete('favorite')
    const query = params.toString()
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
  }, [searchParams, comboId, isAuthenticated, addFavorite, pathname, router])

  const selectedAvailability = selectedSize ? availabilityBySize.get(selectedSize) : undefined
  const selectedOutOfStock = selectedAvailability?.is_out_of_stock === true
  // available=null ("sin límite conocido") nunca debe convertirse en un tope
  // de cantidad — computeQuantityMax espera `available` numérico; se omite
  // por completo en ese caso, igual que una variante de tshirt/cap no
  // gestionada (ver quantity_limit.ts).
  const quantityMax = computeQuantityMax(
    selectedAvailability && selectedAvailability.available !== null ? { available: selectedAvailability.available } : undefined
  )

  // Cambia la talla seleccionada y, en el mismo evento, recorta la cantidad
  // ya elegida si supera el stock de la nueva talla (Caso F: cambiar la
  // talla del combo recalcula el stock dinámico) — nunca la sube. Se hace
  // acá, dentro del propio handler de click (no en un useEffect ni leyendo
  // un ref durante el render, ver regla react-hooks: un ref/efecto solo
  // debe usarse para sincronizar con algo externo a React, y esto es una
  // reacción directa a una interacción del usuario) — mismo resultado que
  // el ajuste-en-el-cuerpo-del-render de ProductPurchasePanel.tsx, sin el
  // patrón que ese lint rule desaconseja.
  function handleSelectSize(size: string) {
    const nextSize = selectedSize === size ? null : size
    setSelectedSize(nextSize)
    setError(null)

    const nextAvailability = nextSize ? availabilityBySize.get(nextSize) : undefined
    if (nextAvailability && nextAvailability.available !== null && quantity > nextAvailability.available) {
      setQuantity(Math.max(nextAvailability.available, 1))
    }
  }

  // Validación + armado de la línea de carrito, compartido entre "Agregar
  // al carrito" y "Comprar ahora" (mismo patrón que
  // ProductPurchasePanel.tsx — ver ese archivo): único punto de verdad, o
  // null tras fijar `error` cuando algo falta.
  function buildCartItem() {
    if (hasSizeChoice && !selectedSize) {
      setError('Selecciona una talla')
      return null
    }

    if (!selectedSize) {
      setError('Selecciona una talla')
      return null
    }

    if (!isVariantPurchasable(true, selectedAvailability)) {
      setError('Esta talla está agotada')
      return null
    }

    if (quantity < 1) {
      setError('Selecciona una cantidad válida')
      return null
    }

    if (selectedAvailability && selectedAvailability.available !== null && quantity > selectedAvailability.available) {
      setError(`Solo quedan ${selectedAvailability.available} unidad(es) disponibles de esta talla`)
      return null
    }

    setError(null)

    return {
      productType: 'combo' as const,
      productId: comboId,
      // Sin tabla de variantes propia: el id del combo hace de variantId
      // (ver types/cart.ts) — `size` desambigua líneas de distinta talla
      // del mismo combo (ver isSameLine en cart_utils.ts). El color de cada
      // camiseta del combo es interno (combo_tshirt_items.color, fijado por
      // el Admin) — nunca viaja acá, el servidor lo resuelve por su cuenta
      // en prepare_wompi_payment.
      variantId: comboId,
      name,
      slug,
      reference,
      color: '',
      size: selectedSize as Size,
      price,
      originalPrice,
      freeShipping,
      image,
      quantity,
      stock: selectedAvailability?.available ?? DEFAULT_VARIANT_STOCK,
      lowStock: selectedAvailability?.is_low_stock,
    }
  }

  function handleAddToCart() {
    const item = buildCartItem()
    if (!item) return

    addItem(item)
    showToast(`${name} se agregó al carrito`)
    openCartDrawer()
    setQuantity(1)
  }

  // "Comprar ahora": misma validación y misma línea de carrito que
  // "Agregar al carrito" (ver ProductPurchasePanel.tsx para el
  // razonamiento completo) — agrega y redirige directo al checkout.
  function handleBuyNow() {
    const item = buildCartItem()
    if (!item) return

    addItem(item)
    router.push('/carrito')
  }

  if (comboFullyOutOfStock) {
    return (
      <div className="flex flex-col gap-6">
        <div className="flex items-center gap-2 text-red-600 dark:text-red-400 font-medium">
          <span className="w-2.5 h-2.5 rounded-full bg-red-600 dark:bg-red-400" />
          Agotado
        </div>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Este combo no tiene unidades disponibles por el momento.
        </p>
        <div className="flex gap-3">
          <button
            type="button"
            disabled
            className="flex-1 bg-gray-200 dark:bg-gray-800 text-gray-400 dark:text-gray-500 py-4 rounded-full flex items-center justify-center gap-2 text-sm font-medium tracking-wide cursor-not-allowed"
          >
            <ShoppingCart size={18} />
            AGOTADO
          </button>
          <FavoriteButton
            productType="combo"
            productId={comboId}
            size={18}
            authRedirectPath={pathname}
            className="w-14 h-14 shrink-0 rounded-full border border-gray-300 dark:border-gray-700 flex items-center justify-center hover:border-black dark:hover:border-gray-300 transition"
          />
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-5 md:gap-8">

      {/* "En Stock" — solo cuando la talla seleccionada está gestionada
          (available no nulo) y tiene unidades; sin selección o sin ningún
          componente gestionado, no se muestra nada acá. */}
      {selectedAvailability && selectedAvailability.available !== null && !selectedOutOfStock && (
        <div className="-mb-2 flex items-center gap-1.5 text-sm text-green-700 dark:text-green-400 font-medium">
          <CheckCircle2 size={16} />
          En Stock
        </div>
      )}

      {hasSizeChoice && (
        <div>
          <p className="text-sm font-medium mb-2 md:mb-3">Talla</p>
          <SizeSelector
            sizes={sizes}
            isSelected={(size) => selectedSize === size}
            isDisabled={(size) => !isComboSizeAvailable(availabilityBySize, size)}
            selectedClassName="bg-black text-white border-black dark:bg-black dark:text-white dark:border-white"
            onSelect={handleSelectSize}
          />
        </div>
      )}

      {/* Barra de "últimas unidades" — reacciona a cada cambio de talla
          (selectedAvailability cambia). Solo para tallas gestionadas
          (available no nulo) con unidades. */}
      {selectedAvailability && selectedAvailability.available !== null && !selectedOutOfStock && (
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <p className={`text-xs font-medium ${selectedAvailability.is_low_stock ? 'text-red-600 dark:text-red-400' : 'text-gray-500 dark:text-gray-400'}`}>
              {selectedAvailability.is_low_stock && '¡Últimas unidades! '}
              Solo quedan {selectedAvailability.available} unidad{selectedAvailability.available === 1 ? '' : 'es'} en stock
            </p>
          </div>
          <div className="w-full h-1.5 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${selectedAvailability.is_low_stock ? 'bg-red-500' : 'bg-green-500'}`}
              style={{ width: `${Math.min((selectedAvailability.available / LOW_STOCK_BAR_MAX) * 100, 100)}%` }}
            />
          </div>
        </div>
      )}

      {selectedOutOfStock ? (
        <div className="flex items-center gap-2 text-red-600 dark:text-red-400 font-medium text-sm">
          <span className="w-2 h-2 rounded-full bg-red-600 dark:bg-red-400" />
          Esta talla está agotada
        </div>
      ) : (
        <div>
          <p className="text-sm font-medium mb-2 md:mb-3">Cantidad</p>
          <QuantitySelector value={quantity} onChange={setQuantity} max={quantityMax} />
        </div>
      )}

      <FormAlert error={error ?? undefined} />

      <div className="flex flex-col gap-3">
        <div className="flex gap-3">
          <button
            type="button"
            onClick={handleAddToCart}
            disabled={selectedOutOfStock}
            className="flex-1 bg-black text-white py-4 rounded-full flex items-center justify-center gap-2 text-sm font-medium tracking-wide hover:bg-gray-800 dark:bg-black dark:text-white dark:hover:bg-gray-800 transition disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-black"
          >
            <ShoppingCart size={18} />
            AGREGAR AL CARRITO
          </button>

          <FavoriteButton
            productType="combo"
            productId={comboId}
            size={18}
            authRedirectPath={pathname}
            className="w-14 h-14 shrink-0 rounded-full border border-gray-300 dark:border-gray-700 flex items-center justify-center hover:border-black dark:hover:border-gray-300 transition"
          />
        </div>

        <button
          type="button"
          onClick={handleBuyNow}
          disabled={selectedOutOfStock}
          className="w-full bg-red-600 text-white py-4 rounded-full flex items-center justify-center gap-2 text-sm font-medium tracking-wide hover:bg-red-700 transition disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-red-600"
        >
          COMPRAR AHORA
        </button>
      </div>

    </div>
  )
}
