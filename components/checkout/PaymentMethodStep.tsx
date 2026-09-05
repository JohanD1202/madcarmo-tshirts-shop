'use client'

import { useState } from 'react'
import { startWompiPaymentAction } from '@/lib/actions/wompi_payment_actions'
import { getGa4Identity } from '@/lib/analytics/ga4_identity'
import { useCart } from '@/contexts/CartContext'
import PaymentMethodsRow from '@/components/layout/PaymentMethodsRow'
import type { CheckoutBuyerInfo } from '@/types/checkout'

type PaymentMethodStepProps = {
  buyerInfo: CheckoutBuyerInfo
  onRedirecting: () => void
  // Código de cupón ya aplicado en el checkout (ver useDiscountCode), o
  // null si no se aplicó ninguno. Se reenvía tal cual a
  // startWompiPaymentAction — prepare_wompi_payment lo vuelve a validar de
  // forma autoritativa, nunca se confía en lo que esta vista previa mostró.
  discountCode: string | null
}

// Prepara el intento de pago (Server Action, recalcula el precio real
// server-side — ver lib/actions/wompi_payment_actions.ts) y redirige al
// Web Checkout de Wompi. NO crea el pedido acá: eso solo ocurre cuando
// Wompi confirma el pago aprobado (webhook de eventos), nunca por llegar
// a esta pantalla ni por hacer click en "Pagar".
//
// prepare_wompi_payment (Fase 1) sigue siendo la ÚNICA autoridad sobre si
// hay stock: este componente nunca reserva ni valida disponibilidad por su
// cuenta, solo reacciona a lo que la RPC ya decidió. Si otro cliente se
// llevó las últimas unidades entre que se agregó al carrito y este click,
// startWompiPaymentAction devuelve { ok: false, error } (el mensaje ya
// nombra el producto/variante, ver
// 20260908010000_prepare_wompi_payment_stock_error_detail.sql) — nunca se
// redirige a Wompi en ese caso, y se refresca el carrito (Fase 3) para que
// la cantidad/disponibilidad visibles queden correctas de inmediato.
export default function PaymentMethodStep({ buyerInfo, onRedirecting, discountCode }: PaymentMethodStepProps) {
  const { refreshStock } = useCart()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handlePay() {
    if (loading) return // evita doble envío por doble click antes de que el botón se deshabilite

    setLoading(true)
    setError(null)

    // Fase 2: el carrito lo lee el servidor (getServerCart) — no se le pasa
    // `items` desde el cliente. Antes de iniciar el pago se re-sincroniza el
    // carrito local para que el resumen refleje exactamente lo que el
    // servidor va a cobrar.
    await refreshStock()

    // Medición GA4 (best-effort, ver lib/analytics/ga4_identity.ts): casi
    // siempre ya está resuelta (warm-up en app/carrito/page.tsx al montar
    // el checkout) — si por lo que sea no lo está, getGa4Identity() nunca
    // lanza y como mucho tarda su propio timeout interno. Si falla o
    // devuelve null en ambos campos, el checkout continúa exactamente
    // igual: gaIdentity solo viaja hasta payment_attempts, nunca decide si
    // se puede pagar.
    const gaIdentity = await getGa4Identity()
    const result = await startWompiPaymentAction(buyerInfo, discountCode, gaIdentity)

    if (!result.ok) {
      setError(result.error)
      setLoading(false)
      refreshStock()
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

      {/* Métodos de pago disponibles: reutiliza el mismo row de logos del
          Footer / fichas de producto (PaymentMethodsRow ya es responsive —
          flex-wrap + gaps uniformes, cada logo a altura fija con ancho
          automático, sin deformarse ni desbordarse en móvil). No afecta al
          botón de Wompi ni al flujo de checkout. */}
      <div className="mt-8 border-t border-gray-100 dark:border-gray-800 pt-6">
        <p className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-4">
          Métodos de pago disponibles
        </p>
        <PaymentMethodsRow />
      </div>
    </div>
  )
}
