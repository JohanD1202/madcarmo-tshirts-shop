import type { CartItem } from '@/types/cart'
import type { CheckoutBuyerInfo, CheckoutSummary } from '@/types/checkout'
import type { CreateCheckoutOrderResult } from '@/types/database'
import { validateCheckoutBuyerInfo, validateCheckoutShipping } from './checkout_validation'
import { buildCreateCheckoutOrderParams } from './checkout_order_payload'
import { hasActiveSession, callCreateCheckoutOrderRpc } from './checkout_order_repository'

// Errores propios de este flujo: le permiten al componente distinguir
// "falta iniciar sesión" / "el formulario no es válido" de un error real
// de red o de la base de datos, sin tener que parsear mensajes.
export class CheckoutAuthError extends Error {}
export class CheckoutValidationError extends Error {}

export type CreateOrderParams = {
  buyerInfo: CheckoutBuyerInfo
  items: CartItem[]
  summary: CheckoutSummary
}

export type { CreateCheckoutOrderResult as CreateOrderResult } from '@/types/database'

// Punto de entrada único del checkout para persistir el pedido. Reutiliza
// las mismas validaciones que ya bloquean cada paso en la UI
// (validateCheckoutBuyerInfo/validateCheckoutShipping) como última
// guarda antes de llamar a Supabase — en el flujo normal esto nunca
// debería fallar porque el botón "Continuar al pago" solo es alcanzable
// con esos pasos ya completos, pero no depende de que la UI lo garantice
// correctamente.
export async function createOrder({ buyerInfo, items, summary }: CreateOrderParams): Promise<CreateCheckoutOrderResult> {
  const buyerErrors = validateCheckoutBuyerInfo(buyerInfo)
  const shippingErrors = validateCheckoutShipping(buyerInfo)

  if (Object.keys(buyerErrors).length > 0 || Object.keys(shippingErrors).length > 0) {
    throw new CheckoutValidationError('Revisa los datos del formulario antes de continuar.')
  }

  if (items.length === 0) {
    throw new CheckoutValidationError('Tu carrito está vacío.')
  }

  if (!(await hasActiveSession())) {
    throw new CheckoutAuthError('Debes iniciar sesión para completar tu compra.')
  }

  return callCreateCheckoutOrderRpc(buildCreateCheckoutOrderParams(buyerInfo, items, summary))
}
