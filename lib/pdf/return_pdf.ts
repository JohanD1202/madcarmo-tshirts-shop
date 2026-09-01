import type { ReturnDetail } from '@/types/database'
import { getColorValue } from '@/lib/constants/color_map'
import { formatColorName } from '@/lib/utils/format_color_name'
import { formatMoney } from '@/lib/utils/format_money'
import { formatOrderDate, formatOrderTime } from '@/lib/utils/format_date'
import {
  RETURN_REASON_LABELS,
  RETURN_STATUS_LABELS,
  isReturnEvidenceVideo,
} from '@/lib/returns/return_constants'
import { RETURN_CLAIM_TYPE_LABELS, claimTypeForReason } from '@/lib/returns/return_policy'
import { returnsRecipientLines } from '@/lib/config/business'

// Genera y descarga el PDF de una devolución. MISMA infraestructura jsPDF
// que lib/pdf/order_pdf.ts / lib/pdf/pqrsf_pdf.ts (import dinámico de jsPDF,
// primitivas heading/field/text/variantBlock, círculo de color dibujado con
// doc.circle) — no se crea una segunda implementación de PDF.
//
// La fuente de datos es EXACTAMENTE el ReturnDetail que ya resolvió
// getReturnDetailForProfile (cliente) o getAdminReturnDetail (admin) para
// pintar la página — nunca datos del frontend, nunca una segunda consulta.
// `context` solo decide QUÉ secciones incluir: 'customer' omite las notas
// internas del equipo; 'admin' las incluye junto con inspección/reembolso
// completos.
export type ReturnPdfContext = 'customer' | 'admin'

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim()
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean
  const value = parseInt(full, 16) || 0
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

export async function downloadReturnPdf(ret: ReturnDetail, context: ReturnPdfContext = 'customer'): Promise<void> {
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
    setTextStyle({ size: 10 })
    const lines = doc.splitTextToSize(value, contentWidth)
    for (const line of lines) {
      ensureSpace(5)
      text(line, marginX, { size: 10 })
      y += 5
    }
    y += 1.5
  }

  // Círculo de color + "Color: X" / "Talla: X" — misma presentación que
  // order_pdf.ts.variantBlock.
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

  function comboComponentLine(
    item: { name: string; reference: string; quantity: number },
    colorName: string | null,
    size?: string | null,
    colorHex?: string
  ) {
    ensureSpace(5.5)
    text(`   ${item.quantity} ${item.name} (Referencia: ${item.reference})`, marginX + 4, { size: 9.5 })
    y += 5.5
    variantBlock(marginX + 6, colorName, size, colorHex)
  }

  // ---- Encabezado ----
  text('MADCARMO', marginX, { size: 18, bold: true })
  y += 8
  text(`Devolución ${ret.number}`, marginX, { size: 13, bold: true })
  y += 6
  text(`${formatOrderDate(ret.created_at)} · ${formatOrderTime(ret.created_at)}`, marginX, { size: 9.5, color: [107, 114, 128] })
  y += 10

  // ---- Información general ----
  heading('Información general')
  field('Número de devolución', ret.number)
  field('Estado', RETURN_STATUS_LABELS[ret.status] ?? ret.status)
  field('Fecha de solicitud', `${formatOrderDate(ret.created_at)} · ${formatOrderTime(ret.created_at)}`)
  field('Pedido', ret.order_reference)
  y += 2

  // ---- Cliente ----
  heading('Cliente')
  field('Nombre', ret.customer_name)
  field('Correo electrónico', ret.customer_email)
  field('Teléfono', ret.customer_phone)
  y += 2

  // ---- Recogida ----
  heading('Recogida')
  field('Dirección', ret.pickup_address)
  field('Municipio', ret.pickup_city)
  field('Departamento', ret.pickup_department)
  field('Notas', ret.pickup_notes || null)
  if (ret.tracking_number || ret.carrier_info) {
    field('Número de guía', ret.tracking_number)
    field('Transportadora', ret.carrier_info)
  }
  if (ret.pickup_scheduled_at) field('Recogida programada', formatOrderDate(ret.pickup_scheduled_at))
  if (ret.received_at) field('Recibida en bodega', formatOrderDate(ret.received_at))
  y += 2

  // ---- Destinatario de la devolución (rotulado del paquete) ----
  heading('Destinatario de la devolución')
  for (const line of returnsRecipientLines()) field(line.label, line.value)
  y += 2

  // ---- Productos ----
  heading('Productos a devolver')
  let itemsTotal = 0
  for (const item of ret.items) {
    itemsTotal += item.unit_price * item.quantity
    ensureSpace(7)
    text(item.product_name || 'Producto eliminado', marginX, { size: 10.5, bold: true })
    textRight(formatMoney(item.unit_price * item.quantity), { size: 10.5, bold: true })
    y += 5

    if (item.product_reference) {
      text(`Referencia: ${item.product_reference}`, marginX, { size: 9, color: [107, 114, 128] })
      y += 4.5
    }
    variantBlock(marginX, item.color || null, item.size || null)
    text(`Cantidad: ${item.quantity} x ${formatMoney(item.unit_price)}`, marginX, { size: 9, color: [107, 114, 128] })
    y += 5

    if (item.product_type === 'combo' && item.combo) {
      if (item.combo.tshirtItems.length > 0) {
        ensureSpace(5)
        text('Camisetas:', marginX + 2, { size: 9.5, bold: true })
        y += 5
        for (const t of item.combo.tshirtItems) comboComponentLine(t, t.color, null)
      }
      if (item.combo.capItems.length > 0) {
        ensureSpace(5)
        text('Gorras:', marginX + 2, { size: 9.5, bold: true })
        y += 5
        for (const c of item.combo.capItems) comboComponentLine(c, c.color, 'U', c.color_hex)
      }
    }

    text(`Motivo: ${RETURN_REASON_LABELS[item.reason] ?? item.reason}`, marginX, { size: 9.5, bold: true })
    y += 5
    text(`Tipo: ${RETURN_CLAIM_TYPE_LABELS[claimTypeForReason(item.reason)]}`, marginX, { size: 9, color: [107, 114, 128] })
    y += 5
    if (item.reason_detail) field('Detalle del cliente', item.reason_detail)

    if (item.evidence.length > 0) {
      const photos = item.evidence.filter((e) => !isReturnEvidenceVideo(e.storage_path)).length
      const videos = item.evidence.length - photos
      const parts: string[] = []
      if (photos > 0) parts.push(`${photos} foto${photos === 1 ? '' : 's'}`)
      if (videos > 0) parts.push(`${videos} video${videos === 1 ? '' : 's'}`)
      text(`Adjuntos: ${parts.join(' · ')}`, marginX, { size: 9, color: [107, 114, 128] })
      y += 5
    }

    y += 2
    ensureSpace(1)
    doc.setDrawColor(235, 235, 235)
    doc.line(marginX, y, pageWidth - marginX, y)
    y += 5
  }
  ensureSpace(6)
  text('Valor de los productos', marginX, { size: 10, bold: true })
  textRight(formatMoney(itemsTotal), { size: 10, bold: true })
  y += 7

  // ---- Inspección y reembolso ----
  if (ret.inspection_result || ret.refund_amount != null || ret.refunded_at) {
    heading('Inspección y reembolso')
    if (ret.inspection_result) field('Resultado de inspección', RETURN_STATUS_LABELS[ret.inspection_result] ?? ret.inspection_result)
    if (context === 'admin') field('Notas de inspección', ret.inspection_notes || null)
    if (ret.refund_amount != null) field('Valor reembolsado', formatMoney(ret.refund_amount))
    if (context === 'admin') {
      field('Medio de reembolso', ret.refund_method)
      field('Referencia de reembolso', ret.refund_reference)
    }
    if (ret.refunded_at) field('Reembolsada el', `${formatOrderDate(ret.refunded_at)} · ${formatOrderTime(ret.refunded_at)}`)
    y += 2
  }

  // ---- Historial ----
  if (ret.history.length > 0) {
    heading('Historial de estados')
    for (const entry of ret.history) {
      const when = `${formatOrderDate(entry.created_at)} · ${formatOrderTime(entry.created_at)}`
      const label =
        context === 'admin' && entry.previous_status
          ? `${RETURN_STATUS_LABELS[entry.previous_status] ?? entry.previous_status} → ${RETURN_STATUS_LABELS[entry.status] ?? entry.status}`
          : RETURN_STATUS_LABELS[entry.status] ?? entry.status
      ensureSpace(5)
      text(`${when}   ${label}`, marginX, { size: 9.5 })
      y += 5
    }
    y += 2
  }

  // ---- Observaciones internas (solo admin) ----
  if (context === 'admin' && ret.admin_notes?.trim()) {
    heading('Observaciones internas')
    field('Notas', ret.admin_notes)
  }

  doc.save(`${ret.number}.pdf`)
}
