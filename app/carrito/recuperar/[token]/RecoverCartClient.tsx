'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useCart } from '@/contexts/CartContext'
import type { CartItem } from '@/types/cart'

type Props = {
  items: CartItem[]
  removedNames: string[]
  totals: { subtotal: number; discount: number; shippingCost: number; total: number }
}

// Reconstruye el carrito en el navegador a partir del snapshot validado y
// lleva a /carrito. El precio/stock definitivos los resuelve el checkout
// (prepare_wompi_payment) y CartProvider.refreshStock() al montar /carrito
// — acá NO se cobra nada y NO se crea ningún pedido.
export default function RecoverCartClient({ items, removedNames, totals }: Props) {
  const { clear, addItem, isHydrated } = useCart()
  const router = useRouter()
  const [restored, setRestored] = useState(false)
  const ranRef = useRef(false)

  useEffect(() => {
    // Esperar a que el store del carrito resuelva la identidad (invitado vs
    // cuenta) antes de escribir, para no guardar en el bucket equivocado.
    if (!isHydrated || ranRef.current) return
    ranRef.current = true

    clear()
    // track: false — esto reconstruye un carrito YA existente desde un
    // snapshot guardado (correo de recuperación), no es una acción nueva
    // del comprador: no debe generar eventos add_to_cart (ver
    // lib/cart/cart_store.ts).
    for (const item of items) addItem(item, { track: false })
    setRestored(true)

    // Si hay productos retirados, dar un momento para que se vea el aviso
    // antes de redirigir; si no, ir directo.
    const delay = removedNames.length > 0 ? 2500 : 400
    const timer = setTimeout(() => router.push('/carrito'), delay)
    return () => clearTimeout(timer)
  }, [isHydrated, items, removedNames.length, clear, addItem, router])

  return (
    <div>
      <h1 className="text-xl font-semibold text-gray-900 dark:text-gray-50">
        {restored ? 'Carrito restaurado' : 'Restaurando tu carrito…'}
      </h1>
      <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">
        {restored
          ? 'Te estamos llevando a tu carrito para que termines tu compra.'
          : 'Un momento mientras recuperamos tus productos.'}
      </p>

      {removedNames.length > 0 && (
        <div className="mt-4 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 p-3 text-left text-xs text-amber-800 dark:text-amber-300">
          <p className="font-medium">Algunos productos ya no están disponibles y no se agregaron:</p>
          <ul className="mt-1 list-disc list-inside">
            {removedNames.map((name, i) => (
              <li key={`${name}-${i}`}>{name}</li>
            ))}
          </ul>
        </div>
      )}

      <p className="mt-4 text-xs text-gray-400 dark:text-gray-500">
        El total y la disponibilidad se confirman al continuar el pago. El valor mostrado en el correo
        era el de tu carrito al momento de guardarlo
        {totals.total > 0 ? ` (aprox. $${totals.total.toLocaleString('es-CO')})` : ''}.
      </p>

      <Link
        href="/carrito"
        className="mt-6 inline-block rounded-lg bg-gray-900 dark:bg-gray-50 px-5 py-2.5 text-sm font-medium text-white dark:text-gray-900"
      >
        Ir al carrito ahora
      </Link>
    </div>
  )
}
