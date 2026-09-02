import { createAdminClient } from '@/lib/supabase/admin'
import {
  sendAdminNewOrderEmail,
  sendOrderConfirmationEmail,
  sendOrderPackedEmail,
  sendOrderShippedEmail,
  sendOrderDeliveredEmail,
  sendOrderCancelledEmail,
} from '@/lib/email/order_email_service'
import type { SendResult } from '@/lib/email/resend_client'
import { ITEM_COLUMNS, resolveOrderItemsDetail, type OrderItemRow } from '@/lib/services/orders_service'
import type { OrderNotificationData, OrderNotificationItem, OrderStatusChangeEmailData, OrderStatus } from '@/types/database'

const STATUS_CHANGE_ORDER_COLUMNS = 'id, reference, customer_name, customer_email, tracking_number, carrier_info'

const ORDER_COLUMNS = 'id, reference, customer_name, customer_email, subtotal, discount, shipping_cost, total, created_at'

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

  // resolveOrderItemsDetail (orders_service.ts): MISMA resolución de
  // referencia/composición de Combo que ya usan Admin → Pedidos y
  // /rastrear-pedido — nunca un segundo mapeo solo para los correos. Sus
  // propias sub-consultas (fallback de referencia legacy, composición de
  // Combo) leen tablas de catálogo con RLS pública ("anyone can view..."),
  // así que funcionan igual sin importar que este flujo corra sin sesión
  // (webhook de Wompi).
  const typedItems = (await resolveOrderItemsDetail((items ?? []) as OrderItemRow[])) as OrderNotificationItem[]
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

export type OrderStatusChangeNotifiableStatus = Extract<OrderStatus, 'packed' | 'shipped' | 'delivered' | 'cancelled'>

export type OrderStatusChangeNotificationResult =
  | { ok: true; skipped?: false }
  | { ok: true; skipped: true } // ya se había enviado antes para esta MISMA transición — no-op, no es un error
  | { ok: false; error: string }

// Envía el correo correspondiente a UN cambio de estado puntual (ver
// requisitos 6/8/9/10), identificado por su fila en order_status_history
// (historyId) — no por orderId a secas, porque un mismo pedido pasa por
// varias transiciones y cada una notifica una sola vez, independientemente
// de las demás (a diferencia de sendOrderCreatedNotifications, que es
// "una vez por pedido").
//
// Idempotencia (ver requisito 12 "evitar correos duplicados"): reclama la
// fila con notified_at IS NULL, igual patrón que
// sendOrderCreatedNotifications con orders.notifications_sent_at. A
// diferencia de esa función, acá el claim NO se acepta como definitivo si
// el envío falla: se libera (notified_at vuelve a NULL) para que un
// reintento legítimo pueda lograrlo — ver requisito 14 ("no debemos dejar
// al sistema creyendo que el correo fue enviado" si Resend falla). El
// claim sigue protegiendo contra doble click/doble submit concurrente: dos
// llamadas simultáneas para la MISMA fila nunca envían las dos el correo,
// como mucho una gana el claim y la otra recibe skipped:true de inmediato.
export async function sendOrderStatusChangeNotification(
  historyId: string,
  status: OrderStatusChangeNotifiableStatus,
  photo?: { buffer: Buffer; contentType: string }
): Promise<OrderStatusChangeNotificationResult> {
  const admin = createAdminClient()

  const { data: historyRow, error: claimError } = await admin
    .from('order_status_history')
    .update({ notified_at: new Date().toISOString() })
    .eq('id', historyId)
    .is('notified_at', null)
    .select('order_id')
    .maybeSingle()

  if (claimError) return { ok: false, error: `No se pudo reclamar la notificación: ${claimError.message}` }
  if (!historyRow) return { ok: true, skipped: true }

  const { data: order, error: orderError } = await admin
    .from('orders')
    .select(STATUS_CHANGE_ORDER_COLUMNS)
    .eq('id', historyRow.order_id as string)
    .maybeSingle()

  if (orderError || !order) {
    await admin.from('order_status_history').update({ notified_at: null }).eq('id', historyId)
    return { ok: false, error: orderError ? orderError.message : 'Pedido no encontrado' }
  }

  const typedOrder = order as OrderStatusChangeEmailData

  if (!typedOrder.customer_email) {
    await admin.from('order_status_history').update({ notified_at: null }).eq('id', historyId)
    return { ok: false, error: 'El pedido no tiene correo de comprador registrado' }
  }

  let result: SendResult
  switch (status) {
    case 'packed':
      result = await sendOrderPackedEmail(typedOrder.customer_email, typedOrder, photo)
      break
    case 'shipped':
      result = await sendOrderShippedEmail(typedOrder.customer_email, typedOrder)
      break
    case 'delivered':
      result = await sendOrderDeliveredEmail(typedOrder.customer_email, typedOrder)
      break
    case 'cancelled':
      result = await sendOrderCancelledEmail(typedOrder.customer_email, typedOrder)
      break
  }

  if (!result.ok) {
    await admin.from('order_status_history').update({ notified_at: null }).eq('id', historyId)
    return { ok: false, error: result.error }
  }

  return { ok: true }
}
