import { createClient } from '@/lib/supabase/server'
import type { PrepareWompiPaymentParams, PrepareWompiPaymentResult } from '@/types/database'

// Única capa de este flujo que toca Supabase directamente — ni
// checkout_order.ts (orquestación) ni checkout_order_payload.ts (armado de
// payloads) hacen llamadas propias. A diferencia de la versión previa a
// Wompi, usa el cliente de SERVIDOR con sesión (lib/supabase/server.ts) en
// vez del cliente de navegador: este flujo corre dentro de un Server
// Action (lib/actions/wompi_payment_actions.ts), nunca directamente desde
// el navegador — necesario porque el siguiente paso (firmar la integridad
// del pago con Wompi) requiere un secreto que jamás puede llegar al
// cliente (ver lib/payments/wompi_client.ts). auth.uid() se sigue
// resolviendo desde la misma cookie de sesión, así que invitado/
// autenticado se comporta exactamente igual que antes.
//
// prepare_wompi_payment + order_items + payment se crean en una sola
// llamada a la RPC (ver
// supabase/migrations/20260825010000_wompi_payment_rpcs.sql): corre como
// una única transacción de Postgres. A diferencia de create_checkout_order
// (que sí insertaba en orders/order_items/payment), esta RPC solo guarda
// un intento en payment_attempts — el pedido real no existe todavía.
export async function callPrepareWompiPaymentRpc(params: PrepareWompiPaymentParams): Promise<PrepareWompiPaymentResult> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('prepare_wompi_payment', params).single()

  if (error || !data) {
    throw new Error(error?.message ?? 'No se pudo iniciar el pago')
  }

  return data as PrepareWompiPaymentResult
}
