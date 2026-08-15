import type { OrderStatusChangeEmailData } from '@/types/database'
import { escapeHtml, renderEmailLayout, type RenderedEmail } from './layout'

export type OrderShippedEmailData = {
  order: OrderStatusChangeEmailData
}

const URL_RE = /https?:\/\/[^\s<]+/g

// Convierte líneas sueltas de texto libre (carrier_info: nombre de la
// transportadora + opcionalmente un link de seguimiento + notas) en HTML
// seguro: escapa todo primero, y SOLO envuelve en <a> lo que ya era una URL
// literal dentro de ese texto — nunca arma ni adivina un link (ver
// requisito "no inventar URLs de transportadoras, usar exactamente el link
// que el admin proporcionó").
function renderCarrierInfo(carrierInfo: string): string {
  return escapeHtml(carrierInfo)
    .split('\n')
    .map((line) => line.replace(URL_RE, (url) => `<a href="${url}" style="color:#000000;">${url}</a>`))
    .join('<br />')
}

// Correo al pasar Empacado -> Enviado (ver requisito 8): número de guía +
// transportadora, tal como el admin los ingresó — nunca datos inventados.
export function renderOrderShippedEmail({ order }: OrderShippedEmailData): RenderedEmail {
  const firstName = (order.customer_name ?? '').split(' ')[0] || 'Hola'

  const bodyHtml = `
    <h1 style="margin:0 0 8px; font-size:20px; color:#000000;">¡Tu pedido ya va en camino, ${escapeHtml(firstName)}!</h1>
    <p style="margin:0 0 20px; font-size:14px; line-height:1.6; color:#374151;">
      Tu pedido <strong>${escapeHtml(order.reference)}</strong> fue despachado. Estos son los datos de envío:
    </p>

    <table role="presentation" width="100%" cellPadding="0" cellSpacing="0" style="background-color:#f9fafb; border-radius:8px; margin-bottom:20px;">
      <tr>
        <td style="padding:16px 20px;">
          <p style="margin:0; font-size:12px; color:#6b7280; text-transform:uppercase; letter-spacing:0.05em;">Número de guía</p>
          <p style="margin:4px 0 16px; font-size:16px; font-weight:600; color:#000000;">${escapeHtml(order.tracking_number ?? '—')}</p>
          <p style="margin:0; font-size:12px; color:#6b7280; text-transform:uppercase; letter-spacing:0.05em;">Transportadora / seguimiento</p>
          <p style="margin:4px 0 0; font-size:14px; line-height:1.6; color:#000000;">${renderCarrierInfo(order.carrier_info ?? '—')}</p>
        </td>
      </tr>
    </table>

    <p style="margin:0 0 20px; font-size:13px; line-height:1.6; color:#6b7280;">
      Puedes usar el número de guía en la página oficial de la transportadora para consultar el estado de tu envío en
      tiempo real.
    </p>

    <p style="margin:24px 0 0; font-size:13px; line-height:1.6; color:#6b7280;">
      También puedes ver el estado de tu pedido con tu referencia y documento desde
      <a href="${process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'}/rastrear-pedido" style="color:#000000;">nuestra página de rastreo</a>.
    </p>
  `

  return {
    subject: `Tu pedido ${order.reference} fue enviado — Madcarmo`,
    html: renderEmailLayout({
      title: `Pedido ${order.reference} enviado`,
      previewText: `Tu pedido ${order.reference} ya va en camino. Guía: ${order.tracking_number ?? ''}`,
      bodyHtml,
    }),
  }
}
