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

  if (result.attempt_status === 'error') {
    // finalize_wompi_payment_attempt ya registró el motivo en Postgres
    // (RAISE WARNING / payment_attempts.status) — este log es solo para
    // que quede visible también en los logs de la aplicación.
    console.error(`El intento de pago ${transaction.reference} quedó en estado 'error' al procesar la transacción de Wompi ${transaction.id}`)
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
