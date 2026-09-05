import type { CartItem } from '@/types/cart'
import type { CheckoutBuyerInfo } from '@/types/checkout'
import { validateCheckoutBuyerInfo, validateCheckoutShipping } from './checkout_validation'
import { buildPrepareWompiPaymentParams } from './checkout_order_payload'
import { callPrepareWompiPaymentRpc } from './checkout_order_repository'

// Error propio de este flujo: le permite al componente distinguir "el
// formulario no es válido" de un error real de red o de la base de datos,
// sin tener que parsear mensajes.
export class CheckoutValidationError extends Error {}

export type PrepareWompiPaymentInput = {
  buyerInfo: CheckoutBuyerInfo
  items: CartItem[]
  // Cupón ya validado por la preview del checkout (applyDiscountCodeAction)
  // — nunca autoritativo por sí solo, prepare_wompi_payment lo vuelve a
  // validar server-side. undefined/null cuando no se aplicó ninguno.
  discountCode?: string | null
  // Medición GA4 (best-effort, ver lib/analytics/ga4_identity.ts) — viajan
  // tal cual hasta payment_attempts.ga_client_id/ga_session_id (ver
  // checkout_order_payload.ts). NUNCA se validan ni influyen en precio,
  // stock, reservas ni en si el pago se puede iniciar.
  gaClientId?: string | null
  gaSessionId?: string | null
}

export type PreparedWompiPayment = {
  attemptId: string
  reference: string
  amountInCents: number
  currency: string
}

// Punto de entrada único del checkout para iniciar un pago con Wompi.
// Reutiliza las mismas validaciones que ya bloquean cada paso en la UI
// (validateCheckoutBuyerInfo/validateCheckoutShipping) como última guarda
// antes de llamar a Supabase — en el flujo normal esto nunca debería
// fallar porque el botón "Pagar" solo es alcanzable con esos pasos ya
// completos, pero no depende de que la UI lo garantice correctamente.
//
// A diferencia del viejo createOrder(), esto NO crea un pedido: solo
// prepara un intento de pago (payment_attempts) con el precio real ya
// recalculado server-side. El pedido real solo se crea cuando Wompi
// confirma el pago aprobado (ver lib/payments/wompi_payment_service.ts).
export async function prepareWompiPayment({
  buyerInfo,
  items,
  discountCode,
  gaClientId,
  gaSessionId,
}: PrepareWompiPaymentInput): Promise<PreparedWompiPayment> {
  const buyerErrors = validateCheckoutBuyerInfo(buyerInfo)
  const shippingErrors = validateCheckoutShipping(buyerInfo)

  if (Object.keys(buyerErrors).length > 0 || Object.keys(shippingErrors).length > 0) {
    throw new CheckoutValidationError('Revisa los datos del formulario antes de continuar.')
  }

  if (items.length === 0) {
    throw new CheckoutValidationError('Tu carrito está vacío.')
  }

  // Sin chequeo de sesión: prepare_wompi_payment acepta tanto compradores
  // autenticados (profile_id = auth.uid()) como invitados (profile_id
  // NULL) — mismo criterio que create_checkout_order tenía (ver
  // 20260807010000_guest_checkout.sql). El correo/nombre/documento del
  // comprador siempre sale de buyerInfo, nunca de la sesión.
  const result = await callPrepareWompiPaymentRpc(
    buildPrepareWompiPaymentParams(buyerInfo, items, discountCode, gaClientId, gaSessionId)
  )

  return {
    attemptId: result.attempt_id,
    reference: result.reference,
    amountInCents: result.amount_in_cents,
    currency: result.currency,
  }
}
