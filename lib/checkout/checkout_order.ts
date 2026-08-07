import type { CartItem } from '@/types/cart'
import type { CheckoutBuyerInfo, CheckoutSummary } from '@/types/checkout'
import type { CreateCheckoutOrderResult } from '@/types/database'
import { validateCheckoutBuyerInfo, validateCheckoutShipping } from './checkout_validation'
import { buildCreateCheckoutOrderParams } from './checkout_order_payload'
import { callCreateCheckoutOrderRpc } from './checkout_order_repository'

// Error propio de este flujo: le permite al componente distinguir "el
// formulario no es válido" de un error real de red o de la base de datos,
// sin tener que parsear mensajes.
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

  // Sin chequeo de sesión: create_checkout_order acepta tanto compradores
  // autenticados (profile_id = auth.uid()) como invitados (profile_id
  // NULL) — ver 20260807010000_guest_checkout.sql. El correo/nombre/
  // documento del comprador siempre sale de buyerInfo, nunca de la sesión.
  return callCreateCheckoutOrderRpc(buildCreateCheckoutOrderParams(buyerInfo, items, summary))
}
