import { after } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { sendOrderCreatedNotifications } from '@/lib/notifications/order_notifications_service'
import { sendGa4PurchaseEvent } from '@/lib/analytics/ga4_purchase_event'
import type { WompiTransaction } from './wompi_client'
import type { FinalizeWompiPaymentAttemptResult, WompiCheckoutPayload } from '@/types/database'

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

    // Medición GA4 (Measurement Protocol) — `purchase`. Este es el ÚNICO
    // punto del proyecto que puede disparar este evento: exactamente el
    // mismo guard de idempotencia que ya evita reenviar el correo de
    // arriba (aprobado + primera vez que se procesa + pedido realmente
    // creado) — un webhook duplicado o un reintento entra por
    // already_processed=true y nunca llega hasta acá.
    //
    // after() (misma API que ya usa app/api/payments/wompi/events/route.ts
    // para no demorar la respuesta 200 a Wompi) difiere TODO esto —
    // incluida la lectura de payment_attempts de abajo — hasta después de
    // que este caller (el webhook o getWompiReturnStatusAction) ya haya
    // respondido/renderizado. Cualquier fallo (falta de configuración, red,
    // timeout) queda contenido en su propio try/catch: JAMÁS puede
    // revertir ni demorar un pedido que en este punto YA está aprobado,
    // pagado y con su stock consumido en Postgres.
    try {
      after(async () => {
        try {
          const { data: attempt } = await admin
            .from('payment_attempts')
            .select('ga_client_id, ga_session_id, checkout_payload')
            .eq('reference', transaction.reference)
            .maybeSingle()

          if (!attempt) {
            console.error(`[ga4-mp] no se encontró payment_attempts para ${transaction.reference} — no se envía purchase`)
            return
          }

          await sendGa4PurchaseEvent({
            orderReference: result.order_reference ?? transaction.reference,
            clientId: (attempt.ga_client_id as string | null) ?? null,
            sessionId: (attempt.ga_session_id as string | null) ?? null,
            checkoutPayload: attempt.checkout_payload as WompiCheckoutPayload,
          })
        } catch (err) {
          console.error(
            `[ga4-mp] no se pudo enviar el evento purchase para ${transaction.reference} (el pedido ${result.order_id} ya está confirmado, esto NO lo afecta):`,
            err
          )
        }
      })
    } catch (err) {
      // after() lanza si se invoca fuera de un ciclo de vida de request de
      // Next.js (no debería ocurrir en producción — sí puede ocurrir si
      // esta función se invoca fuera de ese contexto, ej. un script o un
      // test). Nunca debe tumbar el resultado ya calculado arriba.
      console.error('[ga4-mp] no se pudo programar el envío de purchase (no afecta el pedido ya aprobado):', err)
    }
  }

  return result
}
