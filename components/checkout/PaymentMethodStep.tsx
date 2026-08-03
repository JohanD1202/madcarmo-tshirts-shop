'use client'

import Link from 'next/link'
import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { createOrder } from '@/lib/checkout/checkout_order'
import type { CartItem } from '@/types/cart'
import type { CheckoutBuyerInfo, CheckoutSummary } from '@/types/checkout'

type PaymentMethodStepProps = {
  buyerInfo: CheckoutBuyerInfo
  items: CartItem[]
  summary: CheckoutSummary
  onOrderCreated: (reference: string) => void
}

// Pago todavía no está integrado (Wompi pendiente): este paso solo crea el
// pedido (orders + order_items, ver lib/checkout/checkout_order.ts) con
// status 'pending' y ningún registro en `payment` — la creación del pago
// queda para cuando exista esa integración. orders.profile_id es NOT NULL
// en la base de datos, así que crear un pedido requiere sesión iniciada;
// si no la hay, se pide iniciar sesión en vez de intentar el insert.
export default function PaymentMethodStep({ buyerInfo, items, summary, onOrderCreated }: PaymentMethodStepProps) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [needsLogin, setNeedsLogin] = useState(false)

  async function handleFinalize() {
    setLoading(true)
    setError(null)
    setNeedsLogin(false)

    try {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()

      if (!user) {
        setNeedsLogin(true)
        return
      }

      const order = await createOrder({ profileId: user.id, buyerInfo, items, summary })
      onOrderCreated(order.reference)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear el pedido. Intenta de nuevo.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="text-center py-6">
      <p className="text-sm text-gray-500">
        El pago en línea estará disponible próximamente. Al finalizar, registramos tu pedido y te contactaremos para coordinar el pago.
      </p>

      {needsLogin && (
        <p className="text-sm text-red-600 mt-4">
          Inicia sesión para completar tu compra.{' '}
          <Link href="/login" className="underline hover:text-black">
            Iniciar sesión
          </Link>
        </p>
      )}

      {error && <p className="text-sm text-red-600 mt-4">{error}</p>}

      <button
        type="button"
        onClick={handleFinalize}
        disabled={loading}
        className="mt-6 w-full bg-black text-white py-4 rounded-full text-sm font-medium tracking-wide hover:bg-gray-800 transition disabled:opacity-40 disabled:cursor-not-allowed"
      >
        {loading ? 'Procesando…' : 'Finalizar compra'}
      </button>
    </div>
  )
}
