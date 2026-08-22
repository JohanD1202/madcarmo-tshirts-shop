'use client'

import { useState } from 'react'
import { Download, Loader2 } from 'lucide-react'
import type { AdminOrderDetail, AdminOrderItemComboCap, AdminOrderItemComboTshirt } from '@/types/database'
import { getColorValue } from '@/lib/constants/color_map'
import { formatMoney } from '@/lib/utils/format_money'
import { formatOrderDate, formatOrderTime } from '@/lib/utils/format_date'
import { ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS } from '@/lib/constants/order_status'

type DownloadOrderPdfButtonProps = { order: AdminOrderDetail }

// '#RRGGBB' -> [r,g,b] (0-255) para jsPDF.setFillColor, que solo acepta
// componentes numéricos — nunca strings CSS. Soporta también '#RGB' corto
// (mismo formato que ya usan APPAREL_COLOR_PALETTE/COLOR_MAP).
function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim()
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean
  const value = parseInt(full, 16) || 0
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

// Botón "Descargar en PDF" de /admin/pedidos/[id] (ver requisito 4). No crea
// una segunda fuente de datos: recibe el MISMO `order` (AdminOrderDetail)
// que ya resolvió getAdminOrder para renderizar la página — jsPDF solo lo
// vuelca a páginas de PDF, nunca vuelve a pedir nada al servidor. jsPDF se
// importa dinámicamente (solo cuando el admin hace click) para no engordar
// el bundle de la ficha de pedido con una librería que la mayoría de visitas
// a esta página nunca va a usar.
export default function DownloadOrderPdfButton({ order }: DownloadOrderPdfButtonProps) {
  const [generating, setGenerating] = useState(false)

  async function handleDownload() {
    if (generating) return
    setGenerating(true)

    try {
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

      // Círculo relleno de color — mismo dato (nombre resuelto vía
      // getColorValue, o color_hex ya conocido para gorras) que ya usa
      // VariantDisplay.tsx en la UI; acá se dibuja con las primitivas de
      // jsPDF porque un <span> de React no existe dentro de un PDF, no hay
      // ninguna implementación de círculo que reutilizar en este medio.
      function colorDot(afterText: string, x: number, colorName: string, colorHex?: string | null) {
        const dotX = x + doc.getTextWidth(afterText) + 3
        const dotY = y - 1.1
        const [r, g, b] = hexToRgb(colorHex || getColorValue(colorName))
        doc.setFillColor(r, g, b)
        doc.setDrawColor(180, 180, 180)
        doc.circle(dotX, dotY, 1.4, 'FD')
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
        // Fija el tamaño de fuente ANTES de medir: splitTextToSize mide
        // contra la fuente actualmente seteada en `doc` (todavía en 8.5 del
        // label recién dibujado) — sin esto el ancho de línea calculado no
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
        item: AdminOrderItemComboTshirt | AdminOrderItemComboCap,
        colorName: string | null,
        colorHex?: string
      ) {
        ensureSpace(5.5)
        const label = `   ${item.quantity} ${item.name} (Referencia: ${item.reference})`
        text(label, marginX + 4, { size: 9.5 })
        if (colorName) colorDot(label, marginX + 4, colorName, colorHex)
        y += 5.5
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
      if (order.newsletter_discount > 0) {
        field(
          `Descuento Newsletter${order.newsletter_discount_percentage != null ? ` (${order.newsletter_discount_percentage}%)` : ''}`,
          `-${formatMoney(order.newsletter_discount)}`
        )
      }
      field('Envío', formatMoney(order.shipping_cost))
      field('Total', formatMoney(order.total))
      y += 2

      // ---- Cliente ----
      heading('Información del cliente')
      field('Nombre', order.customer_name)
      field('Correo electrónico', order.customer_email)
      field('Documento', order.customer_document)
      field('Teléfono', order.customer_phone)
      y += 2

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
        const variant = [item.color, item.size].filter(Boolean).join(' / ')
        text(item.product_name ?? 'Producto eliminado', marginX, { size: 10.5, bold: true })
        textRight(formatMoney(item.quantity * item.unit_price), { size: 10.5, bold: true })
        y += 5

        if (item.product_reference) {
          text(`Referencia: ${item.product_reference}`, marginX, { size: 9, color: [107, 114, 128] })
          y += 4.5
        }
        if (variant) {
          text(variant, marginX, { size: 9, color: [107, 114, 128] })
          y += 4.5
        }
        text(`Cantidad: ${item.quantity} x ${formatMoney(item.unit_price)}`, marginX, { size: 9, color: [107, 114, 128] })
        y += 5

        if (item.product_type === 'combo' && item.combo) {
          if (item.combo.tshirtItems.length > 0) {
            ensureSpace(5)
            text('Camisetas:', marginX + 2, { size: 9.5, bold: true })
            y += 5
            for (const tshirtItem of item.combo.tshirtItems) comboComponentLine(tshirtItem, tshirtItem.color)
          }
          if (item.combo.capItems.length > 0) {
            ensureSpace(5)
            text('Gorras:', marginX + 2, { size: 9.5, bold: true })
            y += 5
            for (const capItem of item.combo.capItems) comboComponentLine(capItem, capItem.color, capItem.color_hex)
          }
        }

        y += 3
        ensureSpace(1)
        doc.setDrawColor(235, 235, 235)
        doc.line(marginX, y, pageWidth - marginX, y)
        y += 5
      }

      doc.save(`${order.reference}.pdf`)
    } finally {
      setGenerating(false)
    }
  }

  return (
    <button
      type="button"
      onClick={handleDownload}
      disabled={generating}
      className="flex items-center gap-2 border dark:border-gray-700 px-4 py-2 rounded-lg text-sm hover:border-black dark:hover:border-gray-300 transition disabled:opacity-50 shrink-0"
    >
      {generating ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
      {generating ? 'Generando…' : 'Descargar en PDF'}
    </button>
  )
}
