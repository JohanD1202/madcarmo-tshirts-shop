'use client'

import Image from 'next/image'
import Link from 'next/link'
import { Minus, Plus, Trash2 } from 'lucide-react'
import type { CartItem } from '@/types/cart'
import { useCart } from '@/contexts/CartContext'
import VariantDisplay from '@/components/ui/VariantDisplay'
import ComboCompositionToggle from '@/components/ui/ComboCompositionToggle'
import TshirtReferenceBadge from '@/components/ui/TshirtReferenceBadge'

type CartItemRowProps = {
  item: CartItem
  onChangeQuantity: (quantity: number) => void
  onRemove: () => void
  // Si se pasa, TODA la fila (imagen, nombre, referencia, color/talla,
  // precio — cualquier zona que no sea un control) se vuelve un único link
  // al detalle del producto (mismo slug/ruta que ProductCard/CapCard:
  // /producto/{slug} para camisetas, /gorras/{slug} para gorras), y este
  // callback se dispara al hacer click — CartDrawer pasa `close` acá para
  // cerrarse a sí mismo al navegar. Sin este prop (ver CheckoutSummaryStep,
  // que reutiliza esta misma fila para el resumen del checkout) la fila
  // queda exactamente igual que antes: sin link, sin tocar su
  // comportamiento actual.
  onNavigate?: () => void
}

// "Stretched card": un único <Link> absolutamente posicionado que cubre
// TODA la fila (`inset-0` sobre el contenedor `relative`), en vez de links
// separados alrededor de la imagen y el nombre — un intento anterior con
// links separados dejaba huecos sin cubrir (el padding, la línea de
// precio/talla, el espacio entre imagen y texto) que seguían sin responder
// al click, que es exactamente el bug reportado ("visualmente sigue sin
// ser clickeable").
//
// z-index explícito en TRES niveles (no basta con dejar que el orden del
// DOM decida el apilado): el wrapper de la imagen ya necesita
// `position: relative` por el `fill` de next/image, así que sin un z-index
// explícito quedaría en el mismo nivel de apilado que el overlay y —al
// venir después en el DOM— lo taparía, capturando el click ahí y
// rompiendo justo el caso "click en la imagen" que este cambio busca
// arreglar. Por eso: overlay en z-10 (por encima del wrapper de imagen,
// que se queda en su nivel implícito/auto = 0) y los controles reales
// (botón eliminar, stepper de cantidad) en z-20 (por encima del overlay) —
// así sus clicks los reciben ellos y nunca disparan la navegación, sin
// necesidad de e.stopPropagation() en cada uno. El overlay se coloca
// PRIMERO en el DOM (no al final) para que el orden de tabulación con
// teclado siga el orden visual normal: enlace del producto primero, luego
// eliminar, luego el stepper.
export default function CartItemRow({ item, onChangeQuantity, onRemove, onNavigate }: CartItemRowProps) {
  const subtotal = item.price * item.quantity

  // Composición del Combo (camisetas/gorras incluidas) — resuelta por
  // CartProvider para TODOS los combos del carrito a la vez (ver
  // contexts/CartContext.tsx, comboCompositions), nunca por esta fila
  // individualmente: CartDrawer y el checkout muestran el mismo carrito al
  // mismo tiempo, así que una consulta por fila repetiría el mismo comboId.
  // undefined mientras carga o para líneas que no son Combo — ComboComposition
  // simplemente no se renderiza en ese caso.
  const { comboCompositions } = useCart()
  const combo = item.productType === 'combo' ? comboCompositions.get(item.productId) : undefined
  // Carritos guardados en localStorage antes de que `slug` existiera no lo
  // tienen (mismo criterio que item.reference, ver types/cart.ts) — sin
  // slug no hay a dónde enlazar, así que la fila se degrada a la
  // presentación de solo lectura de siempre (sin overlay).
  const productHref = item.slug
    ? item.productType === 'cap'
      ? `/gorras/${item.slug}`
      : item.productType === 'combo'
        ? `/combos/${item.slug}`
        : `/producto/${item.slug}`
    : null
  const clickable = Boolean(onNavigate && productHref)

  return (
    <div className="relative flex gap-3 sm:gap-4 py-4 sm:py-6 border-b border-gray-100 dark:border-gray-800">
      {clickable && (
        <Link href={productHref!} onClick={onNavigate} className="absolute inset-0 z-10">
          <span className="sr-only">Ver detalle de {item.name}</span>
        </Link>
      )}

      <div className="relative w-20 h-24 sm:w-24 sm:h-28 shrink-0 rounded-xl overflow-hidden bg-gray-100 dark:bg-gray-800">
        <Image src={item.image} alt={item.name} fill className="object-cover" />
      </div>

      <div className="flex-1 min-w-0 flex flex-col justify-between">
        <div className="flex items-start justify-between gap-3 sm:gap-4">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-medium">{item.name}</h3>
            {item.reference && (
              <p className="mt-0.5">
                <TshirtReferenceBadge reference={item.reference} size="xs" />
              </p>
            )}
            <div className="mt-1.5">
              <VariantDisplay color={item.color} size={item.size} displaySize="md" layout="inline" />
            </div>
            {item.productType === 'combo' && combo && <ComboCompositionToggle combo={combo} className="mt-2" />}
            {/* Precio unitario. Con promoción vigente (item.originalPrice ya
                viene resuelto server-side por cart_enrichment, > item.price)
                se muestra el precio actual + el original tachado, con el
                MISMO tratamiento visual que PriceDisplay/los cards de
                producto (actual en rojo, original en gris tachado) — sin
                porcentaje. Sin promoción, exactamente igual que antes. */}
            <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 mt-1">
              {item.originalPrice > item.price ? (
                <>
                  <span className="font-bold text-red-600 dark:text-red-500">${item.price.toLocaleString('es-CO')}</span>{' '}
                  <span className="text-gray-400 dark:text-gray-500 line-through">
                    ${item.originalPrice.toLocaleString('es-CO')}
                  </span>{' '}
                  c/u
                </>
              ) : (
                <>
                  <span className="font-bold text-gray-700 dark:text-gray-200">${item.price.toLocaleString('es-CO')}</span> c/u
                </>
              )}
            </p>
          </div>

          <button
            type="button"
            aria-label="Eliminar producto"
            onClick={onRemove}
            className="relative z-20 text-gray-400 hover:text-red-600 dark:text-gray-500 dark:hover:text-red-500 transition shrink-0"
          >
            <Trash2 size={18} />
          </button>
        </div>

        <div className="flex items-center justify-between mt-3 sm:mt-4">
          <div className="relative z-20 inline-flex items-center border border-gray-300 dark:border-gray-700 rounded-full overflow-hidden">
            <button
              type="button"
              onClick={() => onChangeQuantity(item.quantity - 1)}
              disabled={item.quantity <= 1}
              aria-label="Disminuir cantidad"
              className="w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-30 disabled:hover:bg-transparent transition"
            >
              <Minus size={13} />
            </button>
            <span className="w-8 sm:w-10 text-center text-xs sm:text-sm">{item.quantity}</span>
            <button
              type="button"
              onClick={() => onChangeQuantity(item.quantity + 1)}
              disabled={item.quantity >= item.stock}
              aria-label="Aumentar cantidad"
              className="w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-30 disabled:hover:bg-transparent transition"
            >
              <Plus size={13} />
            </button>
          </div>

          <p className="font-bold">${subtotal.toLocaleString('es-CO')}</p>
        </div>

        {/* Fase 3: item.stock ya es la disponibilidad real (Fase 1/3, ver
            CartProvider.refreshStock) para camisetas gestionadas —
            item.lowStock es la bandera que ya evaluó Postgres contra el
            umbral configurado en Admin -> Stock, nunca reimplementada acá. */}
        {item.lowStock && (
          <p className="relative z-20 text-xs text-red-600 dark:text-red-400 mt-1.5">
            ¡Solo quedan {item.stock} unidad{item.stock === 1 ? '' : 'es'} en stock!
          </p>
        )}
      </div>
    </div>
  )
}
