'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter, usePathname, useSearchParams } from 'next/navigation'
import { ShoppingCart, CheckCircle2 } from 'lucide-react'
import type { CapVariant, VariantAvailability } from '@/types/database'
import { DEFAULT_VARIANT_STOCK } from '@/lib/cart/cart_constants'
import { LOW_STOCK_BAR_MAX } from '@/lib/constants/stock_display'
import { computeQuantityMax, isVariantPurchasable } from '@/lib/stock/quantity_limit'
import { pushViewItem } from '@/lib/analytics/ga4_dataclayer'
import { useCart } from '@/contexts/CartContext'
import { useCartDrawer } from '@/contexts/CartDrawerContext'
import { useToast } from '@/contexts/ToastContext'
import { useFavorites } from '@/contexts/FavoritesContext'
import FormAlert from '@/components/admin/FormAlert'
import ColorSelector from '@/components/ui/ColorSelector'
import SizeSelector from '@/components/ui/SizeSelector'
import FavoriteButton from '@/components/ui/FavoriteButton'
import QuantitySelector from '@/components/tshirts/QuantitySelector'

type CapPurchasePanelProps = {
  capId: string
  slug: string
  name: string
  reference: string
  // Precio FINAL ya con la promoción vigente aplicada (ver
  // computeDiscountedPrice en app/gorras/[slug]/page.tsx). Igual contrato
  // que ProductPurchasePanel.price.
  price: number
  // Precio base sin descuento y flag de envío gratis de la promoción — se
  // guardan tal cual en la línea del carrito (mismo criterio que
  // ProductPurchasePanel). Sin promoción vigente, originalPrice === price y
  // freeShipping === false.
  originalPrice: number
  freeShipping: boolean
  // Color único y fijo de la gorra — se muestra con el mismo ColorSelector
  // que ProductPurchasePanel, solo que con una única opción ya seleccionada
  // (nada que elegir, ver comentario más abajo).
  color: string
  image: string
  // Siempre exactamente una, talla 'U' (ver createCap en caps_service.ts) —
  // se muestra con el mismo SizeSelector que ProductPurchasePanel, fija y
  // sin poder deseleccionarse (ver comentario más abajo).
  variant: CapVariant
  // Fase 4A: disponibilidad real de ESA única variante, ya resuelta
  // server-side (ver app/gorras/[slug]/page.tsx ->
  // getVariantAvailability). undefined = no gestionada (disponibilidad
  // ilimitada, comportamiento anterior a Fase 4A) — a diferencia de
  // ProductPurchasePanel (varias variantes, un arreglo + Map), acá alcanza
  // un único valor opcional porque una gorra siempre tiene una sola.
  availability?: VariantAvailability
  // "Bajo pedido" (cap.made_to_order): mismo contrato que
  // ProductPurchasePanel.madeToOrder — muestra "Bajo Pedido" en vez de
  // "En Stock", sin tocar la lógica de inventario/checkout.
  madeToOrder?: boolean
}

// Reducido de components/tshirts/ProductPurchasePanel.tsx (ver ese
// archivo): recibe price (final con promoción), originalPrice y freeShipping
// como props independientes, igual contrato que ProductPurchasePanel — el
// precio con descuento se calcula en app/gorras/[slug]/page.tsx. Color y talla SÍ
// reutilizan ColorSelector/SizeSelector (mismos componentes de
// visualización que camisetas, ver requisito "no crear una implementación
// paralela") con un único valor ya seleccionado — no hay nada que elegir
// (una gorra tiene un único color y una única talla universal 'U'), pero el
// círculo/cuadrito se ve y se comporta exactamente igual que en el detalle
// de una camiseta. FavoriteButton SÍ se reutiliza tal cual (mismo
// componente/posición/flujo de "recordar" tras login que
// ProductPurchasePanel). Indicadores de stock (Fase 4A): mismos criterios
// exactos que ProductPurchasePanel (checkmark "En Stock", barra +
// "últimas unidades", bloqueo total si agotada) — sin variantes que
// cambiar, así que no hace falta recalcular nada al seleccionar (siempre
// es la única `variant`).
export default function CapPurchasePanel({ capId, slug, name, reference, price, originalPrice, freeShipping, color, image, variant, availability, madeToOrder = false }: CapPurchasePanelProps) {
  const canPurchase = isVariantPurchasable(variant.available, availability)
  const quantityMax = computeQuantityMax(availability)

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

  // view_item (medición GA4) — una sola vez al montar la ficha. A
  // diferencia de ProductPurchasePanel, acá SÍ se incluye item_variant: una
  // gorra siempre tiene un único color y una única talla ('U'), no hay
  // selección pendiente que "inventar" — es la variante real y única de
  // este producto.
  useEffect(() => {
    if (viewItemFiredRef.current) return
    viewItemFiredRef.current = true
    pushViewItem({
      item_id: reference || capId,
      item_name: name,
      item_category: 'cap',
      item_variant: [color, variant.size].filter(Boolean).join(' / '),
      price,
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- debe correr una sola vez, al montar esta ficha (ver viewItemFiredRef).
  }, [])

  // Mismo flujo "usuario no autenticado → se autentica" que
  // ProductPurchasePanel.tsx (ver ese archivo para el razonamiento
  // detallado): al volver de /login o /registro con ?favorite=<capId>, se
  // guarda el favorito automáticamente una sola vez y se limpia el query
  // param.
  useEffect(() => {
    const favoriteParam = searchParams.get('favorite')
    if (!favoriteParam || favoriteParam !== capId) return
    if (!isAuthenticated || favoriteParamProcessed.current) return

    favoriteParamProcessed.current = true
    addFavorite('cap', capId)

    const params = new URLSearchParams(searchParams.toString())
    params.delete('favorite')
    const query = params.toString()
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
  }, [searchParams, capId, isAuthenticated, addFavorite, pathname, router])

  // Validación + armado de la línea de carrito, compartido entre "Agregar
  // al carrito" y "Comprar ahora" (mismo patrón que
  // ProductPurchasePanel.tsx — ver ese archivo): único punto de verdad, o
  // null tras fijar `error` cuando algo falta.
  function buildCartItem() {
    if (!canPurchase) {
      setError('Esta gorra no está disponible')
      return null
    }

    if (quantity < 1) {
      setError('Selecciona una cantidad válida')
      return null
    }

    if (availability && quantity > availability.available) {
      setError(`Solo quedan ${availability.available} unidad(es) disponibles`)
      return null
    }

    setError(null)

    return {
      productType: 'cap' as const,
      productId: capId,
      variantId: variant.id,
      name,
      slug,
      reference,
      color,
      size: variant.size,
      price,
      originalPrice,
      freeShipping,
      image,
      quantity,
      stock: availability?.available ?? DEFAULT_VARIANT_STOCK,
      lowStock: availability?.is_low_stock,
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

  if (!canPurchase) {
    return (
      <div className="flex flex-col gap-6">
        <div className="flex items-center gap-2 text-red-600 dark:text-red-400 font-medium">
          <span className="w-2.5 h-2.5 rounded-full bg-red-600 dark:bg-red-400" />
          Agotado
        </div>
        <div>
          <p className="text-sm font-medium mb-2 md:mb-3">Color</p>
          <ColorSelector colors={[color]} isSelected={() => true} onSelect={() => {}} />
        </div>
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
            productType="cap"
            productId={capId}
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

      {madeToOrder ? (
        <div className="-mb-2 flex items-center gap-1.5 text-sm text-green-700 dark:text-green-400 font-medium">
          <CheckCircle2 size={16} />
          Bajo Pedido
        </div>
      ) : availability ? (
        <div className="-mb-2 flex items-center gap-1.5 text-sm text-green-700 dark:text-green-400 font-medium">
          <CheckCircle2 size={16} />
          En Stock
        </div>
      ) : null}

      <div>
        <p className="text-sm font-medium mb-2 md:mb-3">Color</p>
        <ColorSelector colors={[color]} isSelected={() => true} onSelect={() => {}} />
      </div>

      <div>
        <p className="text-sm font-medium mb-2 md:mb-3">Talla</p>
        <SizeSelector
          sizes={[variant.size]}
          isSelected={() => true}
          onSelect={() => {}}
          selectedClassName="bg-black text-white border-black dark:bg-black dark:text-white dark:border-white"
        />
      </div>

      {availability && (
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <p className={`text-xs font-medium ${availability.is_low_stock ? 'text-red-600 dark:text-red-400' : 'text-gray-500 dark:text-gray-400'}`}>
              {availability.is_low_stock && '¡Últimas unidades! '}
              Solo quedan {availability.available} unidad{availability.available === 1 ? '' : 'es'} en stock
            </p>
          </div>
          <div className="w-full h-1.5 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${availability.is_low_stock ? 'bg-red-500' : 'bg-green-500'}`}
              style={{ width: `${Math.min((availability.available / LOW_STOCK_BAR_MAX) * 100, 100)}%` }}
            />
          </div>
        </div>
      )}

      <div>
        <p className="text-sm font-medium mb-2 md:mb-3">Cantidad</p>
        <QuantitySelector value={quantity} onChange={setQuantity} max={quantityMax} />
      </div>

      <FormAlert error={error ?? undefined} />

      <div className="flex flex-col gap-3">
        <div className="flex gap-3">
          <button
            type="button"
            onClick={handleAddToCart}
            disabled={!variant.available}
            className="flex-1 bg-black text-white py-4 rounded-full flex items-center justify-center gap-2 text-sm font-medium tracking-wide hover:bg-gray-800 dark:bg-black dark:text-white dark:hover:bg-gray-800 transition disabled:opacity-50"
          >
            <ShoppingCart size={18} />
            AGREGAR AL CARRITO
          </button>

          <FavoriteButton
            productType="cap"
            productId={capId}
            size={18}
            authRedirectPath={pathname}
            className="w-14 h-14 shrink-0 rounded-full border border-gray-300 dark:border-gray-700 flex items-center justify-center hover:border-black dark:hover:border-gray-300 transition"
          />
        </div>

        <button
          type="button"
          onClick={handleBuyNow}
          disabled={!variant.available}
          className="w-full bg-red-600 text-white py-4 rounded-full flex items-center justify-center gap-2 text-sm font-medium tracking-wide hover:bg-red-700 transition disabled:opacity-50"
        >
          COMPRAR AHORA
        </button>
      </div>

    </div>
  )
}
