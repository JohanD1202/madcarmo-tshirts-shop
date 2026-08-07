'use server'

import { after } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { sendOrderCreatedNotifications } from '@/lib/notifications/order_notifications_service'

// Se llama desde PaymentMethodStep justo después de que createOrder()
// confirma el pedido. Nunca lanza ni bloquea la UI del checkout: el pedido
// ya se creó exitosamente antes de que esta función se invoque, así que un
// correo que falla no debe deshacer ni demorar esa operación (ver requisito
// "El envío de correos NO debe impedir la creación del pedido").
//
// Verificación de pertenencia (evita que un llamador arbitrario dispare
// notificaciones de un pedido ajeno):
//   - Con sesión: cliente de servidor normal (respeta RLS) — la policy
//     "customer sees own orders" (profile_id = auth.uid()) solo deja ver
//     el pedido a quien lo creó, así que un orderId ajeno simplemente no
//     devuelve fila.
//   - Sin sesión (invitado, ver 20260807010000_guest_checkout.sql): no hay
//     RLS que verificar contra un profile_id que no existe. Se usa el
//     admin client SOLO para confirmar que orderId (un UUID aleatorio de
//     122 bits, nunca expuesto públicamente — el comprador solo ve
//     `reference`) corresponde a un pedido con profile_id IS NULL. Esto
//     impide que una llamada anónima use esta acción para disparar
//     notificaciones de un pedido de un usuario autenticado (esos siempre
//     tienen profile_id no nulo, por lo que esta condición nunca los
//     alcanza).
//
// after(): el envío real de los dos correos ocurre después de que la
// respuesta ya volvió al cliente (ver node_modules/next/dist/docs/.../
// after.md) — el checkout no espera a que Resend responda.
export async function notifyOrderCreatedAction(orderId: string): Promise<void> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const orderExists = user
    ? !!(await supabase.from('orders').select('id').eq('id', orderId).maybeSingle()).data
    : !!(await createAdminClient().from('orders').select('id').eq('id', orderId).is('profile_id', null).maybeSingle()).data

  if (!orderExists) return

  after(async () => {
    try {
      await sendOrderCreatedNotifications(orderId)
    } catch (err) {
      console.error(`Error enviando notificaciones del pedido ${orderId}:`, err)
    }
  })
}
