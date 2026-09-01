import { FREE_SHIPPING_THRESHOLD } from '@/lib/cart/cart_constants'

type FreeShippingProgressProps = {
  // Subtotal actual del carrito, con descuentos de producto ya aplicados —
  // MISMO valor que computeCartTotals usa para decidir el envío gratis por
  // umbral (ver cart_utils.ts). Se pasa desde CartDrawer (useCart().totals).
  subtotal: number
  // totals.freeShipping tal cual: ya combina "subtotal >= umbral" con
  // "algún item trae promoción de envío gratis". No se recalcula acá.
  freeShipping: boolean
}

// Contador/progreso de envío gratis dentro del drawer del carrito, arriba
// del primer producto. NO define ni recalcula el umbral ni el criterio de
// envío gratis: reutiliza FREE_SHIPPING_THRESHOLD (única fuente, compartida
// con el motor de envío) y el flag totals.freeShipping que ya calcula el
// carrito. Como deriva 100% de `totals`, se mantiene sincronizado solo al
// agregar/quitar productos, cambiar cantidades o aplicar/quitar
// promociones que muevan el subtotal.
export default function FreeShippingProgress({ subtotal, freeShipping }: FreeShippingProgressProps) {
  const remaining = Math.max(0, FREE_SHIPPING_THRESHOLD - subtotal)
  const pct = freeShipping
    ? 100
    : Math.min(100, Math.round((subtotal / FREE_SHIPPING_THRESHOLD) * 100))

  return (
    <div className="shrink-0 border-b border-gray-100 dark:border-gray-800 px-6 py-4">
      {freeShipping ? (
        <p className="text-sm font-semibold uppercase tracking-wide text-red-600">
          ¡Tienes envío gratis!
        </p>
      ) : (
        <p className="text-sm text-gray-700 dark:text-gray-300">
          Faltan{' '}
          <span className="font-semibold text-black dark:text-white">
            ${remaining.toLocaleString('es-CO')}
          </span>{' '}
          para envío gratis
        </p>
      )}

      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-gray-800">
        <div
          className={`h-full rounded-full transition-[width] duration-300 ease-out ${
            freeShipping ? 'bg-red-600' : 'bg-black dark:bg-white'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}
