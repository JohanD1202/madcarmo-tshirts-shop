import { createAdminClient } from '@/lib/supabase/admin'
import { sendOrderCreatedNotifications } from '@/lib/notifications/order_notifications_service'
import type { WompiTransaction } from './wompi_client'
import type { FinalizeWompiPaymentAttemptResult } from '@/types/database'

// Punto único donde una transacción de Wompi (ya sea que llegue por el
// webhook de eventos o por la consulta activa que hace la página de
// retorno como respaldo, ver app/carrito/retorno/page.tsx) se traduce en
// un cambio de estado real. SOLO se llama desde servidor: usa el cliente
// service_role porque finalize_wompi_payment_attempt está otorgada
// exclusivamente a ese rol (nunca a anon/authenticated — ver
// 20260825010000_wompi_payment_rpcs.sql).
//
// Idempotencia: finalize_wompi_payment_attempt ya es idempotente a nivel
// de base de datos (lock + chequeo de estado terminal). Acá solo se
// respeta esa señal (already_processed) para no reenviar el correo de
// confirmación si el pedido ya se había creado en una invocación anterior
// (reintento de Wompi, o carrera entre el webhook y la página de retorno).
export async function processWompiTransactionUpdate(transaction: WompiTransaction): Promise<FinalizeWompiPaymentAttemptResult> {
  const admin = createAdminClient()

  const { data, error } = await admin
    .rpc('finalize_wompi_payment_attempt', {
      p_reference: transaction.reference,
      p_wompi_transaction_id: transaction.id,
      p_wompi_status: transaction.status,
      p_wompi_amount_in_cents: transaction.amount_in_cents,
      p_wompi_currency: transaction.currency,
      p_wompi_payload: transaction,
    })
    .single()

  if (error) throw new Error(`No se pudo finalizar el intento de pago ${transaction.reference}: ${error.message}`)

  const result = data as FinalizeWompiPaymentAttemptResult

  // Diagnóstico server-side (corrección "Wompi aprueba pero el pedido no
  // se crea", ver 20260910000000_finalize_wompi_payment_diagnostics.sql):
  // siempre se deja un rastro estructurado con lo que Wompi mandó y lo que
  // Postgres decidió — no solo en el camino de error, para poder comparar
  // un intento que falló contra uno que sí funcionó. No se loguean datos
  // sensibles del comprador (nombre/dirección/documento): esos viven
  // únicamente en payment_attempts.checkout_payload, nunca acá.
  console.log('[wompi] finalize_wompi_payment_attempt', {
    reference: transaction.reference,
    wompi_transaction_id: transaction.id,
    wompi_status: transaction.status,
    attempt_status: result.attempt_status,
    already_processed: result.already_processed,
    order_id: result.order_id,
  })

  if (result.attempt_status === 'error' || result.attempt_status === 'stock_conflict') {
    // finalize_wompi_payment_attempt ya registró el motivo real en
    // payment_attempts.last_error/last_error_detail (columnas nuevas,
    // nunca expuestas al cliente — payment_attempts no tiene RLS pública,
    // esta consulta corre con service_role) — se trae acá para que quede
    // visible en los logs de la aplicación además de en Database -> Logs
    // de Supabase (RAISE WARNING), sin tener que ir a buscarlo aparte.
    const { data: diagnostics } = await admin
      .from('payment_attempts')
      .select('last_error, last_error_detail')
      .eq('reference', transaction.reference)
      .maybeSingle()

    console.error(`[wompi] payment_attempt ${transaction.reference} quedó en '${result.attempt_status}' (transacción Wompi ${transaction.id})`, {
      last_error: diagnostics?.last_error ?? null,
      last_error_detail: diagnostics?.last_error_detail ?? null,
    })
  }

  if (result.attempt_status === 'approved' && !result.already_processed && result.order_id) {
    try {
      await sendOrderCreatedNotifications(result.order_id)
    } catch (err) {
      // El pedido YA quedó creado y pagado — un correo que falla no debe
      // hacer parecer que el pago no se procesó (mismo criterio que
      // notifyOrderCreatedAction, que tampoco propaga errores de envío).
      console.error(`Error enviando notificaciones del pedido ${result.order_id}:`, err)
    }
  }

  return result
}
