import { escapeHtml, renderButton, renderEmailLayout, renderItemsTable, type RenderedEmail } from './layout'
import { formatMoney } from '@/lib/utils/format_money'
import { RETURN_REASON_LABELS } from '@/lib/returns/return_constants'
import type { AdminOrderItemCombo, ReturnReason, ReturnStatus } from '@/types/database'

// Producto de una devolución para el correo — mismas columnas que resuelve
// return_service.ts (snapshot congelado + composición de Combo en vivo). Se
// pasa tal cual a renderItemsTable (lib/email/templates/layout.ts), el
// MISMO componente HTML de productos que usan los correos de pedido: imagen
// no, pero sí nombre + referencia + círculo de color + talla + "Incluye:"
// para Combos.
export type ReturnEmailItem = {
  product_name: string | null
  product_reference?: string | null
  product_type?: 'tshirt' | 'cap' | 'combo'
  color: string | null
  size: string | null
  quantity: number
  unit_price: number
  combo?: AdminOrderItemCombo | null
  reason?: ReturnReason | null
  reason_detail?: string | null
}

// Estados que generan correo al cliente (ver RETURN_STATUS_CUSTOMER_EMAIL en
// return_constants.ts). Hoy solo se disparan en_transito / recibida /
// aceptada_y_reembolsada / rechazada; los demás valores del Extract se
// conservan para renderizar correos de devoluciones históricas
// ('no_aceptada' entre ellos: se unificó en 'rechazada').
export type ReturnStatusEmailStatus = Extract<
  ReturnStatus,
  | 'en_revision'
  | 'aprobada'
  | 'en_transito'
  | 'recibida'
  | 'aceptada'
  | 'aceptada_y_reembolsada'
  | 'no_aceptada'
  | 'rechazada'
  | 'reembolsada'
>

export type ReturnStatusUpdateEmailData = {
  id: string
  number: string
  status: ReturnStatusEmailStatus
  orderReference: string | null
  items: ReturnEmailItem[]
  // Nota que el admin registró en este avance de estado — va al historial y
  // también acá (requisito 16). Puede venir vacía salvo en
  // aceptada_y_reembolsada / rechazada (y aceptada / no_aceptada /
  // reembolsada históricos), donde es obligatoria.
  adminNote?: string | null
  // Solo 'en_transito'.
  trackingNumber?: string | null
  carrierInfo?: string | null
  // Solo 'aceptada_y_reembolsada' (y 'reembolsada' histórico).
  refundAmount?: number | null
  refundMethod?: string | null
}

export type { RenderedEmail }

type StatusCopy = {
  subject: string
  heading: string
  intro: string
  // Párrafo de cierre propio del estado (además del pie estándar del layout).
  closing: string
  // Etiqueta del bloque de nota del equipo (cambia en aceptada/no_aceptada).
  noteLabel: string
}

function copyFor(status: ReturnStatusEmailStatus, number: string): StatusCopy {
  switch (status) {
    case 'en_revision':
      return {
        subject: `Estamos revisando tu devolución ${number} — Madcarmo`,
        heading: 'Estamos revisando tu solicitud de devolución',
        intro:
          'Recibimos tu solicitud y nuestro equipo comenzó a revisar el caso. Te enviaremos un correo en cuanto haya una actualización.',
        closing: 'No necesitas hacer nada por ahora: nosotros te contactamos con el siguiente paso.',
        noteLabel: 'Notas del equipo Madcarmo',
      }
    case 'aprobada':
      return {
        subject: `Tu devolución ${number} fue aprobada — Madcarmo`,
        heading: 'Tu devolución fue aprobada',
        intro:
          'Revisamos tu solicitud y la aprobamos. Coordinaremos contigo la recogida de los productos; recibirás los datos de la transportadora y la guía en el próximo correo, cuando el envío esté en tránsito.',
        closing:
          'Ten los productos listos, sin uso y en su empaque original, para agilizar la recogida.',
        noteLabel: 'Notas del equipo Madcarmo',
      }
    case 'en_transito':
      return {
        subject: `Tu devolución ${number} va en camino a Madcarmo — Madcarmo`,
        heading: 'Tu devolución va en camino a Madcarmo',
        intro:
          'El paquete de tu devolución ya está en tránsito hacia nuestras instalaciones. Puedes hacerle seguimiento con estos datos:',
        closing: 'Te avisaremos apenas recibamos el paquete en bodega.',
        noteLabel: 'Notas del equipo Madcarmo',
      }
    case 'recibida':
      return {
        subject: `Recibimos tu devolución ${number} — Madcarmo`,
        heading: 'Recibimos tu paquete',
        intro:
          'Ya tenemos el paquete de tu devolución en Madcarmo. Ahora procederemos con la inspección correspondiente: verificaremos el estado y las condiciones del producto.',
        closing: 'Te informaremos el resultado en cuanto terminemos la revisión.',
        noteLabel: 'Notas del equipo Madcarmo',
      }
    case 'aceptada':
      return {
        subject: `Tu devolución ${number} fue aceptada — Madcarmo`,
        heading: 'Tu devolución fue aceptada',
        intro:
          'Terminamos la inspección de los productos y tu devolución fue aceptada. A continuación te explicamos el resultado:',
        closing: 'Si corresponde un reembolso, lo procesaremos y te lo confirmaremos por correo.',
        noteLabel: 'Resultado de la inspección',
      }
    case 'no_aceptada':
      return {
        subject: `Resultado de tu devolución ${number} — Madcarmo`,
        heading: 'Tu devolución no fue aceptada',
        intro:
          'Terminamos la inspección de los productos y, lamentablemente, tu devolución no fue aceptada. El motivo es el siguiente:',
        closing:
          'Si tienes dudas sobre esta decisión, respóndenos a este correo o escríbenos por los canales de atención de Madcarmo.',
        noteLabel: 'Motivo',
      }
    case 'rechazada':
      // Sirve para los DOS momentos en que una devolución puede rechazarse:
      // durante "En revisión" (la solicitud no cumple las condiciones, sin
      // pedir el envío del paquete) y tras la inspección física. Por eso el
      // texto no asume que hubo inspección.
      return {
        subject: `Resultado de tu solicitud de devolución ${number} — Madcarmo`,
        heading: 'Tu solicitud de devolución no fue aceptada',
        intro:
          'Revisamos tu solicitud de devolución y no fue aceptada. El motivo es el siguiente:',
        closing:
          'Si tienes dudas sobre esta decisión, respóndenos a este correo o escríbenos por los canales de atención de Madcarmo.',
        noteLabel: 'Motivo del rechazo',
      }
    case 'aceptada_y_reembolsada':
      return {
        subject: `Tu devolución ${number} fue aceptada y reembolsada — Madcarmo`,
        heading: 'Tu devolución fue aceptada y reembolsada',
        intro:
          'Terminamos la inspección de los productos y tu devolución fue aceptada. Procesamos el reembolso correspondiente por el medio indicado; según tu entidad financiera puede tardar unos días hábiles en verse reflejado. A continuación te dejamos el detalle:',
        closing:
          'Gracias por confiar en Madcarmo. Lamentamos los inconvenientes que hayan podido presentarse y agradecemos tu comprensión.',
        noteLabel: 'Resultado de la inspección y del reembolso',
      }
    case 'reembolsada':
      return {
        subject: `Reembolsamos tu devolución ${number} — Madcarmo`,
        heading: 'Procesamos el reembolso de tu devolución',
        intro: 'Realizamos el reembolso correspondiente a tu devolución. Estos son los detalles:',
        closing:
          'Gracias por comprar en Madcarmo. Lamentamos los inconvenientes que este proceso haya podido ocasionarte y esperamos verte pronto de nuevo.',
        noteLabel: 'Notas del equipo Madcarmo',
      }
  }
}

// Un único renderer parametrizado para los 7 cambios de estado que notifican
// al cliente — no una plantilla por estado (requisito 18: reutilizar, crear
// solo lo necesario). Reutiliza el layout, la tabla de productos y el botón
// compartidos de Madcarmo.
export function renderReturnStatusUpdateEmail(data: ReturnStatusUpdateEmailData): RenderedEmail {
  const { id, number, status, orderReference, items, adminNote, trackingNumber, carrierInfo, refundAmount, refundMethod } = data
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'
  const detailUrl = `${siteUrl}/mi-cuenta/devoluciones/${id}`
  const copy = copyFor(status, number)

  const trackingBlock =
    status === 'en_transito'
      ? `<table role="presentation" width="100%" cellPadding="0" cellSpacing="0" style="background-color:#f9fafb; border-radius:8px; margin-bottom:20px;">
          <tr><td style="padding:16px 20px;">
            <p style="margin:0; font-size:12px; color:#6b7280; text-transform:uppercase; letter-spacing:0.05em;">Número de guía</p>
            <p style="margin:4px 0 0; font-size:16px; font-weight:600; color:#000000;">${escapeHtml(trackingNumber ?? '—')}</p>
            <p style="margin:12px 0 0; font-size:12px; color:#6b7280; text-transform:uppercase; letter-spacing:0.05em;">Transportadora</p>
            <p style="margin:4px 0 0; font-size:14px; color:#000000; white-space:pre-line;">${escapeHtml(carrierInfo ?? '—')}</p>
          </td></tr>
        </table>`
      : ''

  const showRefund =
    (status === 'reembolsada' || status === 'aceptada_y_reembolsada') && refundAmount != null
  const refundBlock = showRefund
    ? `<table role="presentation" width="100%" cellPadding="0" cellSpacing="0" style="background-color:#f9fafb; border-radius:8px; margin-bottom:20px;">
          <tr><td style="padding:16px 20px;">
            <p style="margin:0; font-size:12px; color:#6b7280; text-transform:uppercase; letter-spacing:0.05em;">Valor reembolsado</p>
            <p style="margin:4px 0 0; font-size:20px; font-weight:600; color:#000000;">${escapeHtml(formatMoney(refundAmount as number))}</p>
            ${
              refundMethod?.trim()
                ? `<p style="margin:12px 0 0; font-size:12px; color:#6b7280; text-transform:uppercase; letter-spacing:0.05em;">Medio de reembolso</p>
                   <p style="margin:4px 0 0; font-size:14px; color:#000000;">${escapeHtml(refundMethod.trim())}</p>`
                : ''
            }
            <p style="margin:12px 0 0; font-size:12px; color:#6b7280; line-height:1.5;">El tiempo en que se vea reflejado depende de tu entidad financiera y del medio de pago.</p>
          </td></tr>
        </table>`
    : ''

  const noteBlock = adminNote?.trim()
    ? `<table role="presentation" width="100%" cellPadding="0" cellSpacing="0" style="border:1px solid #e5e5e5; border-radius:8px; margin-bottom:20px;">
        <tr><td style="padding:16px 20px;">
          <p style="margin:0 0 6px; font-size:12px; color:#6b7280; text-transform:uppercase; letter-spacing:0.05em;">${escapeHtml(copy.noteLabel)}</p>
          <p style="margin:0; font-size:14px; line-height:1.6; color:#374151; white-space:pre-line;">${escapeHtml(adminNote.trim())}</p>
        </td></tr>
      </table>`
    : ''

  const reasonsList = items
    .filter((it) => it.reason)
    .map(
      (it) =>
        `<li style="margin:2px 0;">${escapeHtml(it.product_name ?? 'Producto')}: ${escapeHtml(
          RETURN_REASON_LABELS[it.reason as ReturnReason] ?? String(it.reason)
        )}${it.reason_detail ? ` — ${escapeHtml(it.reason_detail)}` : ''}</li>`
    )
    .join('')

  const bodyHtml = `
    <h1 style="margin:0 0 8px; font-size:20px; color:#000000;">${escapeHtml(copy.heading)}</h1>
    <p style="margin:0 0 20px; font-size:14px; line-height:1.6; color:#374151;">${escapeHtml(copy.intro)}</p>

    ${trackingBlock}
    ${refundBlock}
    ${noteBlock}

    <table role="presentation" width="100%" cellPadding="0" cellSpacing="0" style="background-color:#f9fafb; border-radius:8px; margin-bottom:12px;">
      <tr><td style="padding:16px 20px;">
        <p style="margin:0; font-size:12px; color:#6b7280; text-transform:uppercase; letter-spacing:0.05em;">Número de devolución</p>
        <p style="margin:4px 0 0; font-size:18px; font-weight:600; color:#000000;">${escapeHtml(number)}</p>
        ${orderReference ? `<p style="margin:8px 0 0; font-size:13px; color:#6b7280;">Pedido ${escapeHtml(orderReference)}</p>` : ''}
      </td></tr>
    </table>

    <p style="margin:16px 0 4px; font-size:12px; color:#6b7280; text-transform:uppercase; letter-spacing:0.05em;">Productos de esta devolución</p>
    ${renderItemsTable(items, formatMoney)}
    ${reasonsList ? `<ul style="margin:0 0 20px; padding-left:18px; font-size:13px; line-height:1.6; color:#6b7280;">${reasonsList}</ul>` : ''}

    <p style="margin:0 0 20px; font-size:13px; line-height:1.6; color:#374151;">${escapeHtml(copy.closing)}</p>

    <div style="margin-top:8px;">${renderButton(detailUrl, 'Ver mi devolución')}</div>
  `

  return {
    subject: copy.subject,
    html: renderEmailLayout({
      title: `Devolución ${number}`,
      previewText: copy.heading,
      bodyHtml,
    }),
  }
}
