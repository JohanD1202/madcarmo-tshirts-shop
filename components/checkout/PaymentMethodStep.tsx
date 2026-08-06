'use client'

import Link from 'next/link'
import { useState } from 'react'
import { createOrder, CheckoutAuthError, CheckoutValidationError } from '@/lib/checkout/checkout_order'
import { notifyOrderCreatedAction } from '@/lib/actions/order_notifications_actions'
import type { CartItem } from '@/types/cart'
import type { CheckoutBuyerInfo, CheckoutSummary } from '@/types/checkout'

type PaymentMethodStepProps = {
  buyerInfo: CheckoutBuyerInfo
  items: CartItem[]
  summary: CheckoutSummary
  onOrderCreated: (reference: string) => void
}

// Pago todavía no está integrado (Wompi pendiente): este paso solo crea el
// pedido completo (orders + order_items + payment, en una sola operación
// atómica — ver lib/checkout/checkout_order.ts) con status 'pending' y
// ningún dato real de proveedor todavía. Sin lógica de Supabase acá: todo
// pasa por createOrder, que a su vez delega en checkout_order_repository.
export default function PaymentMethodStep({ buyerInfo, items, summary, onOrderCreated }: PaymentMethodStepProps) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [needsLogin, setNeedsLogin] = useState(false)

  async function handleFinalize() {
    if (loading) return // evita doble envío por doble click antes de que el botón se deshabilite

    setLoading(true)
    setError(null)
    setNeedsLogin(false)

    try {
      const order = await createOrder({ buyerInfo, items, summary })
      // Fire-and-forget: los correos de confirmación/notificación no deben
      // demorar ni poder romper la transición a la pantalla de éxito (ver
      // lib/actions/order_notifications_actions.ts).
      notifyOrderCreatedAction(order.id).catch((err) => console.error('No se pudo iniciar el envío de notificaciones del pedido', err))
      onOrderCreated(order.reference)
    } catch (err) {
      if (err instanceof CheckoutAuthError) {
        setNeedsLogin(true)
      } else if (err instanceof CheckoutValidationError) {
        setError(err.message)
      } else {
        // No se reemplaza por un mensaje genérico: err.message trae la
        // razón real (de Supabase/Postgres o de red), que es justo lo que
        // hace falta para poder diagnosticar un fallo sin adivinar.
        console.error('Error al crear el pedido', err)
        setError(err instanceof Error ? err.message : 'No se pudo crear tu pedido. Intenta de nuevo en unos segundos.')
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="text-center py-6">
      <p className="text-sm text-gray-500">
        El pago en línea estará disponible próximamente. Al continuar, registramos tu pedido y te contactaremos para coordinar el pago.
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
        {loading ? 'Procesando…' : 'Continuar al pago'}
      </button>
    </div>
  )
}
