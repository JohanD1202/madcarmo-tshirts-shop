import type { PqrsfPdfData } from '@/types/database'
import { formatOrderDate, formatOrderTime } from '@/lib/utils/format_date'
import { businessDaysElapsed } from '@/lib/utils/business_days'
import { getPqrsfDeadlineInfo } from '@/lib/pqrsf/pqrsf_deadline'
import { PQRSF_CASE_TYPE_LABELS, PQRSF_STATUS_LABELS } from '@/lib/pqrsf/pqrsf_constants'

// Genera y descarga el PDF de una PQRSF consultada (FASE 13). Misma
// infraestructura y estructura que lib/pdf/order_pdf.ts (downloadOrderPdf):
// jsPDF se importa dinámicamente adentro para que ningún caller pague su peso
// en el bundle salvo al hacer click en "Descargar PDF"; mismas primitivas
// heading/field; se descarga como `{radicado}.pdf`.
//
// La fuente de datos es EXACTAMENTE el whitelist que devolvió la RPC
// get_pqrsf_status (ver PqrsfPdfData / PublicPqrsfLookup) — nunca datos
// enviados por el frontend, nunca información administrativa interna (la RPC
// no la expone).
export async function downloadPqrsfPdf(data: PqrsfPdfData): Promise<void> {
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
    // Fija el tamaño de fuente ANTES de medir: splitTextToSize mide contra la
    // fuente actualmente seteada en `doc` (mismo detalle que order_pdf.ts).
    setTextStyle({ size: 10 })
    const lines = doc.splitTextToSize(value, contentWidth)
    for (const line of lines) {
      ensureSpace(5)
      text(line, marginX, { size: 10 })
      y += 5
    }
    y += 1.5
  }

  const createdLabel = `${formatOrderDate(data.created_at)} · ${formatOrderTime(data.created_at)}`
  const updatedLabel = `${formatOrderDate(data.updated_at)} · ${formatOrderTime(data.updated_at)}`
  const businessDays = businessDaysElapsed(data.created_at)
  const deadline = getPqrsfDeadlineInfo(data.created_at)
  const deadlineLabel = `${formatOrderDate(deadline.deadlineISO)} · ${formatOrderTime(deadline.deadlineISO)}${
    deadline.isOverdue ? ' (Vencido)' : ''
  }`

  // ---- Encabezado ----
  text('MADCARMO', marginX, { size: 18, bold: true })
  y += 8
  text('INFORMACIÓN DE LA PQRSF', marginX, { size: 13, bold: true })
  y += 6
  text(createdLabel, marginX, { size: 9.5, color: [107, 114, 128] })
  y += 10

  // ---- Datos de la solicitud ----
  heading('Solicitud')
  field('Radicado', data.radicado)
  field('Tipo de caso', PQRSF_CASE_TYPE_LABELS[data.case_type] ?? data.case_type)
  field('Motivo', data.reason)
  field('Asunto', data.subject)
  field('Detalles', data.details)
  y += 2

  // ---- Estado y tiempos ----
  heading('Estado')
  field('Estado', PQRSF_STATUS_LABELS[data.status] ?? data.status)
  field('Fecha de creación', createdLabel)
  field('Fecha de actualización', updatedLabel)
  field('Días hábiles transcurridos', String(businessDays))
  field('Plazo máximo (antes de)', deadlineLabel)

  doc.save(`${data.radicado}.pdf`)
}
