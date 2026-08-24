import type { AdminOrderItem, DocumentType, OrderStatus, OrderPaymentStatus } from '@/types/database'
import { getColorValue } from '@/lib/constants/color_map'
import { formatColorName } from '@/lib/utils/format_color_name'
import { formatMoney } from '@/lib/utils/format_money'
import { formatOrderDate, formatOrderTime } from '@/lib/utils/format_date'
import { ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS } from '@/lib/constants/order_status'

// Forma común a AdminOrderDetail (Admin → Pedidos) y PublicOrderDetail
// (/rastrear-pedido) — generateOrderPdf/downloadOrderPdf es la ÚNICA
// implementación de PDF de pedido en la app (ver requisito "mismos
// componentes/datos/formateo... siempre que sea técnicamente posible" y
// "no crear una segunda fuente de datos"). Los campos exclusivos de Admin
// (cliente, pago, guía) son opcionales — PublicOrderDetail simplemente no
// los trae, así que las secciones correspondientes se omiten solas (ver
// `field`/los `if` de más abajo), nunca hace falta una segunda función.
// `items` reutiliza AdminOrderItem tal cual: ambas fichas ya resuelven sus
// items con la MISMA función (resolveOrderItemsDetail en orders_service.ts),
// incluida la composición real de un Combo.
export type OrderPdfData = {
  reference: string
  created_at: string
  status: OrderStatus
  subtotal: number
  discount: number
  // number | null: PublicOrderDetail lo trae null cuando el pedido es para
  // recoger en tienda (ver checkout) — AdminOrderDetail siempre lo trae
  // numérico, pero el tipo común acá tiene que aceptar ambos.
  shipping_cost: number | null
  total: number
  items: AdminOrderItem[]
  recipient_name: string | null
  recipient_document_type: DocumentType | null
  recipient_document_number: string | null
  shipping_department: string | null
  shipping_city: string | null
  shipping_neighborhood: string | null
  shipping_phone: string
  delivery_method: 'standard' | 'pickup' | null
  // ---- Solo disponibles en AdminOrderDetail (ausentes en el rastreo
  // público — la RPC get_order_tracking nunca los expone) ----
  newsletter_discount?: number
  newsletter_discount_percentage?: number | null
  customer_name?: string | null
  customer_email?: string | null
  customer_document?: string | null
  customer_phone?: string | null
  shipping_address?: string | null
  shipping_complement?: string | null
  shipping_notes?: string | null
  tracking_number?: string | null
  carrier_info?: string | null
  payment?: { status: OrderPaymentStatus; amount: number } | null
}

// '#RRGGBB' -> [r,g,b] (0-255) para jsPDF.setFillColor, que solo acepta
// componentes numéricos — nunca strings CSS. Soporta también '#RGB' corto
// (mismo formato que ya usan APPAREL_COLOR_PALETTE/COLOR_MAP).
function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim()
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean
  const value = parseInt(full, 16) || 0
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

// Genera el PDF de un pedido (Admin → Pedidos y /rastrear-pedido comparten
// esta función — ver OrderPdfData) y lo descarga con el nombre
// `{reference}.pdf` (ORD-XXXXXX.pdf, la referencia ya viene en ese formato
// desde la base de datos). jsPDF se importa dinámicamente adentro (no en
// el nivel de módulo) para que ningún caller pague su peso en el bundle
// salvo cuando el usuario realmente hace click en "Descargar PDF".
export async function downloadOrderPdf(order: OrderPdfData): Promise<void> {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })

  const marginX = 14
  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const contentWidth = pageWidth - marginX * 2
  let y = 20

  function ensureSpace(next: number) {
    if (y + next > pageHeight - 16) {
      doc.addPage()
      y = 20
    }
  }

  function setTextStyle(options: { size?: number; bold?: boolean; color?: [number, number, number] } = {}) {
    doc.setFont('helvetica', options.bold ? 'bold' : 'normal')
    doc.setFontSize(options.size ?? 10)
    const [r, g, b] = options.color ?? [17, 17, 17]
    doc.setTextColor(r, g, b)
  }

  function text(value: string, x: number, options: { size?: number; bold?: boolean; color?: [number, number, number] } = {}) {
    setTextStyle(options)
    doc.text(value, x, y)
  }

  function textRight(value: string, options: { size?: number; bold?: boolean; color?: [number, number, number] } = {}) {
    setTextStyle(options)
    doc.text(value, pageWidth - marginX, y, { align: 'right' })
  }

  // Círculo relleno de color + "Color: Nombre" en una línea, "Talla: X" en
  // la línea siguiente — mismo dato (nombre resuelto vía getColorValue, o
  // color_hex ya conocido para gorras) y misma presentación que ya usa
  // VariantDisplay.tsx (layout="inline") en la UI; acá se dibuja con las
  // primitivas de jsPDF porque un <span> de React no existe dentro de un
  // PDF, no hay ninguna implementación de círculo que reutilizar en este
  // medio. Nunca "Color / Talla" en una sola línea (ver AGENTS.md /
  // requisito de unificación de color+talla en pedidos).
  function variantBlock(x: number, colorName: string | null, size?: string | null, colorHex?: string | null) {
    if (colorName) {
      ensureSpace(5)
      const dotX = x + 1.4
      const dotY = y - 1.1
      const [r, g, b] = hexToRgb(colorHex || getColorValue(colorName))
      doc.setFillColor(r, g, b)
      doc.setDrawColor(180, 180, 180)
      doc.circle(dotX, dotY, 1.4, 'FD')

      setTextStyle({ size: 9.5, bold: true })
      doc.text(`Color: ${formatColorName(colorName)}`, dotX + 3, y)
      y += 5
    }
    if (size) {
      ensureSpace(4.5)
      text(`Talla: ${size}`, x, { size: 9.5, bold: true })
      y += 4.5
    }
  }

  function heading(value: string) {
    ensureSpace(10)
    text(value, marginX, { size: 12, bold: true })
    y += 3
    doc.setDrawColor(220, 220, 220)
    doc.line(marginX, y, pageWidth - marginX, y)
    y += 6
  }

  function field(label: string, value: string | null | undefined) {
    if (!value) return
    ensureSpace(6)
    text(label, marginX, { size: 8.5, color: [107, 114, 128] })
    y += 4
    // Fija el tamaño de fuente ANTES de medir: splitTextToSize mide contra
    // la fuente actualmente seteada en `doc` (todavía en 8.5 del label
    // recién dibujado) — sin esto el ancho de línea calculado no
    // coincidiría con el tamaño real (10) con el que se dibuja `value`.
    setTextStyle({ size: 10 })
    const lines = doc.splitTextToSize(value, contentWidth)
    for (const line of lines) {
      ensureSpace(5)
      text(line, marginX, { size: 10 })
      y += 5
    }
    y += 1.5
  }

  function comboComponentLine(
    item: { name: string; reference: string; quantity: number },
    colorName: string | null,
    size?: string | null,
    colorHex?: string
  ) {
    ensureSpace(5.5)
    const label = `   ${item.quantity} ${item.name} (Referencia: ${item.reference})`
    text(label, marginX + 4, { size: 9.5 })
    y += 5.5
    variantBlock(marginX + 6, colorName, size, colorHex)
  }

  // ---- Encabezado ----
  text('MADCARMO', marginX, { size: 18, bold: true })
  y += 8
  text(`Pedido ${order.reference}`, marginX, { size: 13, bold: true })
  y += 6
  text(`${formatOrderDate(order.created_at)} · ${formatOrderTime(order.created_at)}`, marginX, { size: 9.5, color: [107, 114, 128] })
  y += 10

  // ---- Información general ----
  heading('Información general')
  field('Estado', ORDER_STATUS_LABELS[order.status])
  field('Subtotal', formatMoney(order.subtotal))
  if (order.discount > 0) field('Descuento', `-${formatMoney(order.discount)}`)
  if (order.newsletter_discount && order.newsletter_discount > 0) {
    field(
      `Descuento Newsletter${order.newsletter_discount_percentage != null ? ` (${order.newsletter_discount_percentage}%)` : ''}`,
      `-${formatMoney(order.newsletter_discount)}`
    )
  }
  field('Envío', order.shipping_cost != null ? formatMoney(order.shipping_cost) : null)
  field('Total', formatMoney(order.total))
  y += 2

  // ---- Cliente (solo si hay algún dato — ausente en el rastreo público) ----
  if (order.customer_name || order.customer_email || order.customer_document || order.customer_phone) {
    heading('Información del cliente')
    field('Nombre', order.customer_name)
    field('Correo electrónico', order.customer_email)
    field('Documento', order.customer_document)
    field('Teléfono', order.customer_phone)
    y += 2
  }

  // ---- Destinatario / envío ----
  heading('Destinatario y envío')
  field('Nombre', order.recipient_name)
  const documentLine = [order.recipient_document_type, order.recipient_document_number].filter(Boolean).join(' ')
  field('Documento', documentLine || null)
  field('Teléfono', order.shipping_phone)
  if (order.delivery_method === 'pickup') {
    field('Entrega', 'Recoger en tienda')
  } else {
    field('Dirección', order.shipping_address)
    field('Barrio / Conjunto', order.shipping_neighborhood)
    field('Municipio', order.shipping_city)
    field('Departamento', order.shipping_department)
    field('Complemento', order.shipping_complement)
  }
  field('Notas', order.shipping_notes)
  if (order.tracking_number || order.carrier_info) {
    field('Número de guía', order.tracking_number)
    field('Transportadora / seguimiento', order.carrier_info)
  }
  y += 2

  if (order.payment) {
    heading('Pago')
    field('Estado', PAYMENT_STATUS_LABELS[order.payment.status])
    field('Monto', formatMoney(order.payment.amount))
    y += 2
  }

  // ---- Productos ----
  heading('Productos')
  for (const item of order.items) {
    ensureSpace(7)
    text(item.product_name ?? 'Producto eliminado', marginX, { size: 10.5, bold: true })
    textRight(formatMoney(item.quantity * item.unit_price), { size: 10.5, bold: true })
    y += 5

    if (item.product_reference) {
      text(`Referencia: ${item.product_reference}`, marginX, { size: 9, color: [107, 114, 128] })
      y += 4.5
    }
    variantBlock(marginX, item.color, item.size)
    text(`Cantidad: ${item.quantity} x ${formatMoney(item.unit_price)}`, marginX, { size: 9, color: [107, 114, 128] })
    y += 5

    if (item.product_type === 'combo' && item.combo) {
      if (item.combo.tshirtItems.length > 0) {
        ensureSpace(5)
        text('Camisetas:', marginX + 2, { size: 9.5, bold: true })
        y += 5
        // Las camisetas de un Combo NUNCA muestran su propia "Talla": la
        // talla del Combo (una sola, aplicada a todas sus camisetas —
        // combo_tshirt_items no tiene columna de talla propia, ver COMMENT
        // ON TABLE combo_tshirt_items en 20260829000000_combos.sql) ya se
        // mostró UNA vez arriba, en el variantBlock del item principal del
        // Combo (mismo criterio que ComboComposition.tsx/renderComboComposition
        // en layout.ts — una única representación de "qué mostrar por
        // componente de un Combo", solo traducida a las primitivas de
        // jsPDF acá).
        for (const tshirtItem of item.combo.tshirtItems) comboComponentLine(tshirtItem, tshirtItem.color, null)
      }
      if (item.combo.capItems.length > 0) {
        ensureSpace(5)
        text('Gorras:', marginX + 2, { size: 9.5, bold: true })
        y += 5
        // Las gorras de un Combo siempre usan la talla universal 'U' (ver
        // mismo comentario de combo.size en 20260829000000_combos.sql) —
        // nunca la talla del Combo, que solo aplica a camisetas.
        for (const capItem of item.combo.capItems) comboComponentLine(capItem, capItem.color, 'U', capItem.color_hex)
      }
    }

    y += 3
    ensureSpace(1)
    doc.setDrawColor(235, 235, 235)
    doc.line(marginX, y, pageWidth - marginX, y)
    y += 5
  }

  doc.save(`${order.reference}.pdf`)
}
