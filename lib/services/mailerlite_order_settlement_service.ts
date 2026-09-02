import { createAdminClient } from '@/lib/supabase/admin'
import { completeEcommerceOrder } from '@/lib/mailerlite/ecommerce_client'

// SUPRESIÓN post-compra para AMBOS pipelines de recuperación.
//
// Cuando Madcarmo crea una orden `pending` en MailerLite (para el correo de
// "Pago Abandonado" o de "Carrito Abandonado") y la identidad TERMINA
// comprando, esa orden hay que cerrarla con status='complete': MailerLite
// entonces CANCELA la automatización de abandono ya disparada y el correo no
// sale. La lista de qué cerrar la calcula la RPC list_mailerlite_orders_to_settle
// (une mailerlite_abandoned_cart_events + mailerlite_abandoned_cart_sends
// contra orders/payment_attempts). Este servicio solo ejecuta el PUT y marca
// settled_at.
//
// NO toca el flujo de pago: se ejecuta DESPUÉS, desde el mismo cron que los
// barridos de abandono, como acción secundaria. Un fallo de MailerLite acá
// no rompe nada — el próximo barrido reintenta (settled_at sigue NULL).
//
// SOLO SERVIDOR. Único caller: app/api/cron/abandoned-carts/route.ts.

type SettleRow = {
  source: 'payment' | 'cart'
  ref_id: string
  mailerlite_order_id: string
}

export type SettleResult = {
  processed: number
  settled: number
  failed: number
}

export async function settleMailerLitePaidOrders(opts: { limit?: number } = {}): Promise<SettleResult> {
  const admin = createAdminClient()

  const { data, error } = await admin.rpc('list_mailerlite_orders_to_settle', {
    p_limit: opts.limit ?? 100,
  })

  if (error) throw new Error(`No se pudieron listar órdenes de MailerLite a cerrar: ${error.message}`)

  const rows = (data ?? []) as SettleRow[]
  const result: SettleResult = { processed: rows.length, settled: 0, failed: 0 }

  for (const row of rows) {
    const table =
      row.source === 'payment' ? 'mailerlite_abandoned_cart_events' : 'mailerlite_abandoned_cart_sends'
    const keyColumn = row.source === 'payment' ? 'payment_attempt_id' : 'cart_id'

    try {
      await completeEcommerceOrder(row.mailerlite_order_id)
      await admin
        .from(table)
        .update({ settled_at: new Date().toISOString() })
        .eq(keyColumn, row.ref_id)
      result.settled += 1
    } catch (err) {
      console.error(`[mailerlite-settle] no se pudo cerrar la orden ${row.mailerlite_order_id} (${row.source}):`, err)
      result.failed += 1
    }
  }

  return result
}
