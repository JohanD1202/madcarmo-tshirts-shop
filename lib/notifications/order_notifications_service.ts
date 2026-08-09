import { createAdminClient } from '@/lib/supabase/admin'
import { sendAdminNewOrderEmail, sendOrderConfirmationEmail } from '@/lib/email/order_email_service'
import type { OrderNotificationData, OrderNotificationItem } from '@/types/database'

const ORDER_COLUMNS = 'id, reference, customer_name, customer_email, subtotal, discount, total, created_at'
const ITEM_COLUMNS = 'product_name, color, size, quantity, unit_price'

// Orquesta ambos correos de un pedido nuevo (comprador + administradores,
// ver AGENTS.md / requisito del feature). Usa el cliente service_role
// (lib/supabase/admin.ts) porque necesita: (a) reclamar el pedido para
// notificación saltándose RLS, y (b) llamar get_admin_emails, una RPC
// otorgada únicamente a service_role.
//
// Idempotencia ("evitar correos duplicados"): el UPDATE de abajo con
// `.is('notifications_sent_at', null)` es un claim atómico a nivel de fila
// de Postgres — si dos invocaciones llegan para el mismo orderId (reintento
// de red, doble llamada), como mucho una obtiene una fila de vuelta; la
// otra recibe null y no reenvía nada. El claim se marca ANTES de intentar
// el envío real (no después): prioriza nunca duplicar sobre garantizar
// reintento ante un fallo transitorio del proveedor de correo, que es
// justo el trade-off que pide el requisito.
export async function sendOrderCreatedNotifications(orderId: string): Promise<void> {
  const admin = createAdminClient()

  const { data: order, error: claimError } = await admin
    .from('orders')
    .update({ notifications_sent_at: new Date().toISOString() })
    .eq('id', orderId)
    .is('notifications_sent_at', null)
    .select(ORDER_COLUMNS)
    .maybeSingle()

  if (claimError) throw new Error(`No se pudo reclamar el pedido ${orderId} para notificación: ${claimError.message}`)
  if (!order) return // ya se notificó antes, o el pedido no existe

  const typedOrder = order as OrderNotificationData

  const [{ data: items, error: itemsError }, { data: adminEmails, error: adminEmailsError }] = await Promise.all([
    admin.from('order_items').select(ITEM_COLUMNS).eq('order_id', orderId),
    admin.rpc('get_admin_emails'),
  ])

  if (itemsError) throw new Error(`No se pudieron cargar los productos del pedido ${orderId}: ${itemsError.message}`)
  if (adminEmailsError) throw new Error(`No se pudieron cargar los correos de administradores: ${adminEmailsError.message}`)

  const typedItems = (items ?? []) as OrderNotificationItem[]
  const adminRecipients = ((adminEmails ?? []) as { email: string }[]).map((row) => row.email)

  const sends: Promise<void>[] = []

  if (typedOrder.customer_email) {
    sends.push(
      sendOrderConfirmationEmail(typedOrder.customer_email, { order: typedOrder, items: typedItems }).then((result) => {
        if (!result.ok) console.error(`Error enviando confirmación de pedido ${orderId} al comprador:`, result.error)
      })
    )
  } else {
    console.error(`Pedido ${orderId} sin customer_email: no se envió correo de confirmación al comprador`)
  }

  for (const email of adminRecipients) {
    sends.push(
      sendAdminNewOrderEmail(email, { order: typedOrder, items: typedItems }).then((result) => {
        if (!result.ok) console.error(`Error notificando el pedido ${orderId} al admin ${email}:`, result.error)
      })
    )
  }

  await Promise.allSettled(sends)
}
