'use client'

import { useState } from 'react'
import { startWompiPaymentAction } from '@/lib/actions/wompi_payment_actions'
import type { CartItem } from '@/types/cart'
import type { CheckoutBuyerInfo } from '@/types/checkout'

type PaymentMethodStepProps = {
  buyerInfo: CheckoutBuyerInfo
  items: CartItem[]
  onRedirecting: () => void
}

// Prepara el intento de pago (Server Action, recalcula el precio real
// server-side — ver lib/actions/wompi_payment_actions.ts) y redirige al
// Web Checkout de Wompi. NO crea el pedido acá: eso solo ocurre cuando
// Wompi confirma el pago aprobado (webhook de eventos), nunca por llegar
// a esta pantalla ni por hacer click en "Pagar".
export default function PaymentMethodStep({ buyerInfo, items, onRedirecting }: PaymentMethodStepProps) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handlePay() {
    if (loading) return // evita doble envío por doble click antes de que el botón se deshabilite

    setLoading(true)
    setError(null)

    const result = await startWompiPaymentAction(buyerInfo, items)

    if (!result.ok) {
      setError(result.error)
      setLoading(false)
      return
    }

    // El carrito se limpia justo antes de salir a Wompi (ver onRedirecting
    // en app/carrito/page.tsx) — mismo punto en el que se limpiaba antes
    // de esta integración, cuando ese momento coincidía con "el pedido ya
    // se creó".
    onRedirecting()
    window.location.href = result.checkoutUrl
  }

  return (
    <div className="text-center py-6">
      <p className="text-sm text-gray-500 dark:text-gray-400">
        Serás redirigido a Wompi para completar tu pago de forma segura. Tu pedido se confirma únicamente después de que el pago sea aprobado.
      </p>

      {error && <p className="text-sm text-red-600 dark:text-red-400 mt-4">{error}</p>}

      <button
        type="button"
        onClick={handlePay}
        disabled={loading}
        className="mt-6 w-full bg-black text-white py-4 rounded-full text-sm font-medium tracking-wide hover:bg-gray-800 transition disabled:opacity-40 disabled:cursor-not-allowed"
      >
        {loading ? 'Redirigiendo a Wompi…' : 'Pagar con Wompi'}
      </button>
    </div>
  )
}
