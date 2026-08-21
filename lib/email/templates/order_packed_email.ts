import type { OrderStatusChangeEmailData } from '@/types/database'
import { escapeHtml, renderEmailLayout, type RenderedEmail } from './layout'

export type OrderPackedEmailData = {
  order: OrderStatusChangeEmailData
  // Si el admin adjuntó una foto (ver requisito 5/6), va como inline
  // attachment con este mismo contentId — ver sendOrderStatusChangeNotification
  // en lib/notifications/order_notifications_service.ts. La plantilla solo
  // necesita saber SI hay foto para decidir si renderiza el <img>, nunca el
  // archivo en sí.
  hasPhoto: boolean
}

const PHOTO_CONTENT_ID = 'pedido-empacado'
export { PHOTO_CONTENT_ID as ORDER_PACKED_PHOTO_CONTENT_ID }

// Correo al pasar Confirmado -> Empacado (ver requisito 6). Mismo layout
// compartido que el resto de correos de pedido — no es un diseño nuevo.
export function renderOrderPackedEmail({ order, hasPhoto }: OrderPackedEmailData): RenderedEmail {
  const firstName = (order.customer_name ?? '').split(' ')[0] || 'Hola'

  const bodyHtml = `
    <h1 style="margin:0 0 8px; font-size:20px; color:#000000;">¡Tu pedido ya está empacado, ${escapeHtml(firstName)}!</h1>
    <p style="margin:0 0 20px; font-size:14px; line-height:1.6; color:#374151;">
      Tu pedido <strong>${escapeHtml(order.reference)}</strong> ya fue empacado y queda listo, a la espera de que
      comience el proceso de envío. Te avisaremos apenas salga hacia tu dirección.
    </p>

    ${hasPhoto ? `
    <p style="margin:0 0 12px; font-size:13px; color:#6b7280;">Así quedó tu pedido, listo para viajar:</p>
    <img src="cid:${PHOTO_CONTENT_ID}" alt="Pedido ${escapeHtml(order.reference)} empacado" style="display:block; width:100%; max-width:536px; border-radius:8px; margin-bottom:20px;" />
    ` : ''}

    <p style="margin:24px 0 0; font-size:13px; line-height:1.6; color:#6b7280;">
      Puedes hacer seguimiento a tu pedido en cualquier momento con tu referencia y documento del comprador desde
      <a href="${process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'}/rastrear-pedido" style="color:#000000;">nuestra página de rastreo</a>.
    </p>
  `

  return {
    subject: `Tu pedido ${order.reference} ya está empacado — Madcarmo`,
    html: renderEmailLayout({
      title: `Pedido ${order.reference} empacado`,
      previewText: `Tu pedido ${order.reference} ya fue empacado y está listo para enviarse.`,
      bodyHtml,
    }),
  }
}
