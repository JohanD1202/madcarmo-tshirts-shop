'use server'

import { after } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { sendOrderCreatedNotifications } from '@/lib/notifications/order_notifications_service'

// Se llama desde PaymentMethodStep justo después de que createOrder()
// confirma el pedido. Nunca lanza ni bloquea la UI del checkout: el pedido
// ya se creó exitosamente antes de que esta función se invoque, así que un
// correo que falla no debe deshacer ni demorar esa operación (ver requisito
// "El envío de correos NO debe impedir la creación del pedido").
//
// Verificación de pertenencia: se hace con el cliente de servidor normal
// (respeta RLS), no con el admin client — la policy "customer sees own
// orders" (profile_id = auth.uid()) solo deja ver el pedido a quien lo creó,
// así que un orderId ajeno simplemente no devuelve fila y la función corta
// acá, antes de tocar Resend o listar administradores.
//
// after(): el envío real de los dos correos ocurre después de que la
// respuesta ya volvió al cliente (ver node_modules/next/dist/docs/.../
// after.md) — el checkout no espera a que Resend responda.
export async function notifyOrderCreatedAction(orderId: string): Promise<void> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return

  const { data: order } = await supabase.from('orders').select('id').eq('id', orderId).maybeSingle()
  if (!order) return

  after(async () => {
    try {
      await sendOrderCreatedNotifications(orderId)
    } catch (err) {
      console.error(`Error enviando notificaciones del pedido ${orderId}:`, err)
    }
  })
}
