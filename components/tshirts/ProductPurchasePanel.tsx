'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter, usePathname, useSearchParams } from 'next/navigation'
import { ShoppingCart, CheckCircle2 } from 'lucide-react'
import type { TshirtVariant, VariantAvailability } from '@/types/database'
import { compareSizes } from '@/lib/constants/size_order'
import { DEFAULT_VARIANT_STOCK } from '@/lib/cart/cart_constants'
import { LOW_STOCK_BAR_MAX } from '@/lib/constants/stock_display'
import { isColorOutOfStock, isProductFullyOutOfStock } from '@/lib/tshirts/product_stock_status'
import { pushViewItem } from '@/lib/analytics/ga4_dataclayer'
import { useCart } from '@/contexts/CartContext'
import { useCartDrawer } from '@/contexts/CartDrawerContext'
import { useToast } from '@/contexts/ToastContext'
import { useFavorites } from '@/contexts/FavoritesContext'
import FormAlert from '@/components/admin/FormAlert'
import ColorSelector from '@/components/ui/ColorSelector'
import SizeSelector from '@/components/ui/SizeSelector'
import FavoriteButton from '@/components/ui/FavoriteButton'
import QuantitySelector from './QuantitySelector'
import SizeGuideLink from './SizeGuideLink'

type ProductPurchasePanelProps = {
  tshirtId: string
  slug: string
  name: string
  reference: string
  price: number
  originalPrice: number
  freeShipping: boolean
  image: string
  variants: TshirtVariant[]
  // Fase 3: disponibilidad real por variante, ya resuelta server-side (ver
  // app/producto/[slug]/page.tsx -> getVariantAvailability). Solo
  // trae filas para variantes GESTIONADAS (con fila en
  // tshirt_variant_stock) — una variante ausente de este arreglo es "no
  // gestionada" = comportamiento de siempre (disponibilidad ilimitada,
  // sin ningún indicador de stock).
  availability: VariantAvailability[]
  // Slugs de género del producto (product.genders.map(g => g.slug)) — decide
  // qué "Guía de Tallas" mostrar debajo de Talla (ver SizeGuideLink.tsx).
  genderSlugs: string[]
  // "Bajo pedido" (tshirt.made_to_order): si es true, la ficha muestra
  // "Bajo Pedido" en vez de "En Stock", sin depender de la selección de
  // talla ni de si la variante tiene inventario gestionado. No cambia la
  // lógica de cantidades/reservas/checkout — solo el rótulo.
  madeToOrder?: boolean
}

export default function ProductPurchasePanel({
  tshirtId,
  slug,
  name,
  reference,
  price,
  originalPrice,
  freeShipping,
  image,
  variants,
  availability,
  genderSlugs,
  madeToOrder = false,
}: ProductPurchasePanelProps) {
  const colors = Array.from(new Set(variants.map((v) => v.color)))
  const sizes = Array.from(new Set(variants.map((v) => v.size))).sort(compareSizes)

  const availabilityByVariantId = useMemo(
    () => new Map(availability.map((a) => [a.variant_id, a])),
    [availability]
  )

  // Ver lib/tshirts/product_stock_status.ts para el criterio completo
  // (extraído para poder probarse sin renderizar el componente).
  const productFullyOutOfStock = isProductFullyOutOfStock(variants, availabilityByVariantId)

  const [selectedColor, setSelectedColor] = useState<string | null>(colors[0] ?? null)
  const [selectedSize, setSelectedSize] = useState<string | null>(null)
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

  // view_item (medición GA4) — una sola vez al montar la ficha, sin importar
  // cuántas veces el comprador cambie de color/talla después (esos cambios
  // son estado local, no vuelven a montar este componente). Representa el
  // PRODUCTO, no una variante: todavía no hay una selección real en este
  // punto (sin color/talla elegidos), así que nunca se inventa un
  // item_variant acá — ver ColorSelector/SizeSelector más abajo, que sí
  // condicionan add_to_cart/buy_now a una variante real ya elegida.
  useEffect(() => {
    if (viewItemFiredRef.current) return
    viewItemFiredRef.current = true
    pushViewItem({ item_id: reference || tshirtId, item_name: name, item_category: 'tshirt', price })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- debe correr una sola vez, al montar esta ficha (ver viewItemFiredRef).
  }, [])

  // Caso "usuario no autenticado → se autentica": el corazón de acá (ver
  // FavoriteButton más abajo) manda a /login o /registro con
  // ?next=<esta-ruta>?favorite=<tshirtId> cuando no hay sesión (ver
  // FavoritesContext.tsx). Al volver ya autenticado, se guarda el
  // favorito automáticamente una sola vez y se limpia el query param —
  // así una recarga o volver atrás no lo vuelve a disparar. Espera a
  // `isAuthenticated` (no solo a que exista `user`) para no arriesgar
  // marcar el flujo como "procesado" antes de que FavoritesProvider
  // termine de resolver la sesión.
  useEffect(() => {
    const favoriteParam = searchParams.get('favorite')
    if (!favoriteParam || favoriteParam !== tshirtId) return
    if (!isAuthenticated || favoriteParamProcessed.current) return

    favoriteParamProcessed.current = true
    addFavorite('tshirt', tshirtId)

    const params = new URLSearchParams(searchParams.toString())
    params.delete('favorite')
    const query = params.toString()
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
  }, [searchParams, tshirtId, isAuthenticated, addFavorite, pathname, router])

  // Disponible = catálogo (variant.available, visibilidad) Y, si está
  // gestionada, con unidades reales (Fase 3) — una variante no gestionada
  // pasa esta segunda condición automáticamente (sin fila en el mapa =
  // sin restricción real), preservando el comportamiento anterior.
  function hasRealStock(variant: TshirtVariant): boolean {
    return availabilityByVariantId.get(variant.id)?.is_out_of_stock !== true
  }

  function isSizeAvailable(size: string) {
    return variants.some((v) =>
      v.size === size && v.available && hasRealStock(v) && (!selectedColor || v.color === selectedColor)
    )
  }

  function handleSelectColor(color: string) {
    setSelectedColor(color)
    setError(null)

    const stillAvailable = variants.some((v) =>
      v.size === selectedSize && v.color === color && v.available && hasRealStock(v)
    )
    if (!stillAvailable) setSelectedSize(null)
  }

  const selectedVariant =
    variants.find(
      (v) => v.size === selectedSize && (!selectedColor || v.color === selectedColor) && v.available
    ) ?? null
  const selectedAvailability = selectedVariant ? availabilityByVariantId.get(selectedVariant.id) : undefined
  const selectedOutOfStock = selectedAvailability?.is_out_of_stock === true
  const quantityMax = selectedAvailability ? Math.max(selectedAvailability.available, 1) : undefined

  // Corrección "color sin ninguna talla disponible": distinto de
  // selectedOutOfStock (que depende de haber seleccionado una talla
  // concreta) — esto bloquea la compra apenas se elige un color cuyas
  // tallas están TODAS agotadas, sin esperar a que el usuario intente
  // elegir una talla (que además ya aparecerían todas deshabilitadas, ver
  // isSizeAvailable). Sin color seleccionado (producto sin colores) nunca
  // aplica.
  const selectedColorOutOfStock = selectedColor ? isColorOutOfStock(variants, selectedColor, availabilityByVariantId) : false
  const blockPurchase = selectedOutOfStock || selectedColorOutOfStock

  // Recalcula el máximo permitido apenas cambia la variante seleccionada
  // (talla y/o color) — recorta la cantidad ya elegida si supera el nuevo
  // stock, nunca la sube. Ajuste en el cuerpo del render (no en un
  // useEffect, ver mismo patrón en app/carrito/page.tsx para
  // stepHydratedRef): React re-renderiza con la cantidad ya corregida
  // ANTES de confirmar/pintar, así que nunca se llega a mostrar un
  // stepper con una cantidad que ya no es válida para la variante actual.
  // Sin variante seleccionada o sin datos de disponibilidad (no
  // gestionada) no hay tope real que aplicar.
  const lastClampedVariantIdRef = useRef<string | null | undefined>(undefined)
  if (lastClampedVariantIdRef.current !== selectedVariant?.id) {
    lastClampedVariantIdRef.current = selectedVariant?.id ?? null
    if (selectedAvailability && quantity > selectedAvailability.available) {
      setQuantity(Math.max(selectedAvailability.available, 1))
    }
  }

  // Validación + armado de la línea de carrito, compartido entre "Agregar
  // al carrito" y "Comprar ahora" (ver requisito "reutilizar exactamente
  // las mismas validaciones, no duplicar la lógica"): único punto de
  // verdad que valida color/talla/stock y devuelve el CartItem listo para
  // addItem, o null tras fijar `error` cuando algo falta.
  function buildCartItem() {
    if (colors.length > 0 && !selectedColor) {
      setError('Selecciona un color')
      return null
    }

    if (selectedColorOutOfStock) {
      setError('Existencias agotadas en este color')
      return null
    }

    if (sizes.length > 0 && !selectedSize) {
      setError('Selecciona una talla')
      return null
    }

    const variant = variants.find(
      (v) => v.size === selectedSize && (!selectedColor || v.color === selectedColor) && v.available && hasRealStock(v)
    )

    if (!variant) {
      setError('Esta combinación de color y talla no está disponible')
      return null
    }

    if (quantity < 1) {
      setError('Selecciona una cantidad válida')
      return null
    }

    const variantAvailability = availabilityByVariantId.get(variant.id)
    if (variantAvailability && quantity > variantAvailability.available) {
      setError(`Solo quedan ${variantAvailability.available} unidad(es) disponibles de esta variante`)
      return null
    }

    setError(null)

    return {
      productType: 'tshirt' as const,
      productId: tshirtId,
      variantId: variant.id,
      name,
      slug,
      reference,
      color: variant.color,
      size: variant.size,
      price,
      originalPrice,
      freeShipping,
      image,
      quantity,
      stock: variantAvailability?.available ?? DEFAULT_VARIANT_STOCK,
      lowStock: variantAvailability?.is_low_stock,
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
  // "Agregar al carrito" (buildCartItem) — nada de un segundo sistema de
  // carrito. En vez de abrir el drawer, redirige directo al checkout
  // (/carrito); el item ya quedó agregado al store compartido (useCart),
  // así que si el comprador abandona el checkout sin completarlo, el
  // producto permanece en el carrito exactamente igual que si se hubiera
  // usado "Agregar al carrito".
  function handleBuyNow() {
    const item = buildCartItem()
    if (!item) return

    addItem(item)
    router.push('/carrito')
  }

  if (productFullyOutOfStock) {
    return (
      <div className="flex flex-col gap-6">
        <div className="flex items-center gap-2 text-red-600 dark:text-red-400 font-medium">
          <span className="w-2.5 h-2.5 rounded-full bg-red-600 dark:bg-red-400" />
          Agotado
        </div>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Este producto no tiene unidades disponibles en ninguna variante por el momento.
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
            productType="tshirt"
            productId={tshirtId}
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

      {/* Producto "Bajo pedido": muestra siempre "Bajo Pedido" en vez de
          "En Stock", sin depender de la selección ni del inventario
          gestionado (ver tshirt.made_to_order). Para el resto de productos,
          "En Stock" — solo cuando la variante seleccionada está gestionada y
          tiene unidades; sin selección o variante no gestionada, no se
          muestra nada acá (mismo comportamiento que antes de Fase 3). */}
      {madeToOrder ? (
        <div className="-mb-2 flex items-center gap-1.5 text-sm text-green-700 dark:text-green-400 font-medium">
          <CheckCircle2 size={16} />
          Bajo Pedido
        </div>
      ) : selectedAvailability && !selectedOutOfStock ? (
        <div className="-mb-2 flex items-center gap-1.5 text-sm text-green-700 dark:text-green-400 font-medium">
          <CheckCircle2 size={16} />
          En Stock
        </div>
      ) : null}

      {colors.length > 0 && (
        <div>
          <p className="text-sm font-medium mb-2 md:mb-3">Color</p>
          <ColorSelector
            colors={colors}
            isSelected={(color) => selectedColor === color}
            onSelect={handleSelectColor}
          />
        </div>
      )}

      {/* Corrección "color sin ninguna talla disponible": mensaje claro
          apenas se elige un color totalmente agotado, sin esperar a que el
          usuario intente elegir una talla (que ya aparecerían todas
          deshabilitadas). */}
      {selectedColorOutOfStock && (
        <div className="flex items-center gap-2 text-red-600 dark:text-red-400 font-medium text-sm">
          <span className="w-2 h-2 rounded-full bg-red-600 dark:bg-red-400" />
          Existencias agotadas en este color
        </div>
      )}

      {sizes.length > 0 && (
        <div className="flex flex-col">
          <p className="text-sm font-medium mb-2 md:mb-3">Talla</p>
          <SizeSelector
            sizes={sizes}
            isSelected={(size) => selectedSize === size}
            isDisabled={(size) => !isSizeAvailable(size)}
            selectedClassName="bg-black text-white border-black dark:bg-black dark:text-white dark:border-white"
            onSelect={(size) => {
              setSelectedSize((current) => (current === size ? null : size))
              setError(null)
            }}
          />
          <SizeGuideLink genderSlugs={genderSlugs} />
        </div>
      )}

      {/* Barra de "últimas unidades" — reacciona a cada cambio de
          talla/color (selectedVariant cambia), escalada hasta
          LOW_STOCK_BAR_MAX. Solo para variantes gestionadas con unidades. */}
      {selectedAvailability && !selectedOutOfStock && (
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
          Esta variante está agotada
        </div>
      ) : !selectedColorOutOfStock ? (
        <div>
          <p className="text-sm font-medium mb-2 md:mb-3">Cantidad</p>
          <QuantitySelector value={quantity} onChange={setQuantity} max={quantityMax} />
        </div>
      ) : null}

      <FormAlert error={error ?? undefined} />

      <div className="flex flex-col gap-3">
        <div className="flex gap-3">
          <button
            type="button"
            onClick={handleAddToCart}
            disabled={blockPurchase}
            className="flex-1 bg-black text-white py-4 rounded-full flex items-center justify-center gap-2 text-sm font-medium tracking-wide hover:bg-gray-800 dark:bg-black dark:text-white dark:hover:bg-gray-800 transition disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-black"
          >
            <ShoppingCart size={18} />
            AGREGAR AL CARRITO
          </button>

          <FavoriteButton
            productType="tshirt"
            productId={tshirtId}
            size={18}
            authRedirectPath={pathname}
            className="w-14 h-14 shrink-0 rounded-full border border-gray-300 dark:border-gray-700 flex items-center justify-center hover:border-black dark:hover:border-gray-300 transition"
          />
        </div>

        <button
          type="button"
          onClick={handleBuyNow}
          disabled={blockPurchase}
          className="w-full bg-red-600 text-white py-4 rounded-full flex items-center justify-center gap-2 text-sm font-medium tracking-wide hover:bg-red-700 transition disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-red-600"
        >
          COMPRAR AHORA
        </button>
      </div>

    </div>
  )
}
