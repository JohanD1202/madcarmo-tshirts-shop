import type { AdminCustomerListItem } from '@/types/database'
import { USER_ROLE_LABELS } from '@/lib/constants/user_roles'

// PDF del listado de Admin -> Clientes en formato CARD — misma información
// que el card de la tabla (Nombre / Email / Teléfono / Rol / Newsletter),
// con "—" cuando un dato no existe. Se genera SERVER-SIDE (ruta
// /admin/clientes/pdf): jsPDF corre en Node con doc.output('arraybuffer'),
// así que el navegador nunca carga la lista completa — solo recibe el PDF
// ya armado. Import dinámico de jspdf para no pesar en ningún bundle.
//
// Layout: varias cards por página, salto de página automático, todas las
// páginas incluidas — nunca se truncan clientes en silencio (el caller
// decide qué hacer si `truncated`, ver getAllAdminCustomersForExport).

export type CustomersPdfMeta = {
  // Texto libre que describe el filtro/búsqueda aplicados (para el
  // encabezado del PDF). Ej: "Mostrar Todos", "Solo autenticados + búsqueda \"juan\"".
  filterSummary: string
  generatedAt: Date
  // Total real de clientes que cumplían el filtro (puede ser > items.length
  // si se alcanzó el tope de exportación).
  total: number
  truncated: boolean
}

const NBSP_DASH = '—'

function line(value: string | null | undefined): string {
  const trimmed = (value ?? '').trim()
  return trimmed.length > 0 ? trimmed : NBSP_DASH
}

function newsletterLabel(subscribed: boolean): string {
  return subscribed ? 'Suscrito' : 'No suscrito'
}

function roleLabel(role: AdminCustomerListItem['role']): string {
  return role ? USER_ROLE_LABELS[role] : NBSP_DASH
}

export async function buildCustomersPdf(
  customers: AdminCustomerListItem[],
  meta: CustomersPdfMeta
): Promise<Uint8Array> {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })

  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const marginX = 14
  const marginTop = 18
  const marginBottom = 16
  const contentWidth = pageWidth - marginX * 2

  // Grid de 2 columnas de cards.
  const columns = 2
  const gutter = 6
  const cardWidth = (contentWidth - gutter * (columns - 1)) / columns
  const cardHeight = 40
  const rowGap = 6

  let y = marginTop

  function setText(size: number, bold: boolean, rgb: [number, number, number]) {
    doc.setFont('helvetica', bold ? 'bold' : 'normal')
    doc.setFontSize(size)
    doc.setTextColor(rgb[0], rgb[1], rgb[2])
  }

  function drawHeader() {
    setText(15, true, [17, 17, 17])
    doc.text('Clientes — Madcarmo', marginX, y)
    y += 6
    setText(9, false, [90, 90, 90])
    doc.text(`Filtro: ${meta.filterSummary}`, marginX, y)
    y += 4.5
    const dateStr = meta.generatedAt.toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })
    const countStr = meta.truncated
      ? `${customers.length} de ${meta.total} clientes (exportación limitada)`
      : `${customers.length} cliente${customers.length === 1 ? '' : 's'}`
    doc.text(`${countStr} · Generado: ${dateStr}`, marginX, y)
    y += 7
  }

  function ensureRowSpace() {
    if (y + cardHeight > pageHeight - marginBottom) {
      doc.addPage()
      y = marginTop
    }
  }

  function drawCard(customer: AdminCustomerListItem, colIndex: number) {
    const x = marginX + colIndex * (cardWidth + gutter)

    doc.setDrawColor(220, 220, 220)
    doc.setFillColor(250, 250, 250)
    doc.roundedRect(x, y, cardWidth, cardHeight, 2, 2, 'FD')

    const padX = 4
    let ty = y + 7

    setText(10, true, [17, 17, 17])
    doc.text(doc.splitTextToSize(line(customer.full_name), cardWidth - padX * 2)[0] ?? NBSP_DASH, x + padX, ty)
    ty += 6

    setText(8.5, false, [70, 70, 70])
    const rows: Array<[string, string]> = [
      ['Email', line(customer.email)],
      ['Teléfono', line(customer.phone)],
      ['Rol', roleLabel(customer.role)],
      ['Newsletter', newsletterLabel(customer.newsletter_subscribed)],
    ]
    for (const [label, value] of rows) {
      setText(8, true, [120, 120, 120])
      doc.text(`${label}:`, x + padX, ty)
      setText(8.5, false, [40, 40, 40])
      const valueLines = doc.splitTextToSize(value, cardWidth - padX * 2 - 18)
      doc.text(valueLines[0] ?? NBSP_DASH, x + padX + 18, ty)
      ty += 5.5
    }
  }

  drawHeader()

  if (customers.length === 0) {
    setText(10, false, [120, 120, 120])
    doc.text('No hay clientes para los filtros seleccionados.', marginX, y + 4)
  }

  for (let i = 0; i < customers.length; i += columns) {
    ensureRowSpace()
    for (let c = 0; c < columns && i + c < customers.length; c++) {
      drawCard(customers[i + c], c)
    }
    y += cardHeight + rowGap
  }

  // doc.output('arraybuffer') funciona en Node (a diferencia de doc.save()).
  return new Uint8Array(doc.output('arraybuffer') as ArrayBuffer)
}
