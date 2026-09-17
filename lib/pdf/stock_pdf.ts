import type { AdminStockExportRow } from '@/lib/services/stock_service'
import { getColorValue } from '@/lib/constants/color_map'
import { formatColorName } from '@/lib/utils/format_color_name'
import { formatMoney } from '@/lib/utils/format_money'

// PDF de Admin -> Stock ("Descargar en PDF") — TODO el stock que cumple el
// filtro actual (nunca solo la página visible, ver
// getAllAdminStockRowsForExport), en formato TABLA con encabezado
// repetido en cada página nueva. Se genera SERVER-SIDE (ruta
// /admin/stock/pdf, mismo patrón que /admin/clientes/pdf): jsPDF corre en
// Node con doc.output('arraybuffer'), el navegador nunca recibe la lista
// completa, solo el PDF ya armado. Import dinámico de jspdf (no a nivel de
// módulo) para no pesar en el bundle.
//
// Apaisado ('landscape'): 8 columnas (Producto/Referencia/Tipo/Color/Talla/
// Precio/Disponible/Reservado/Estado) no caben con margen cómodo en A4
// vertical — mismo criterio "evitar columnas superpuestas" del requisito.
// Sin autoTable (no está instalado, ver package.json): la tabla se dibuja
// a mano con columnas de ancho fijo, igual que las cards de
// customers_pdf.ts y el layout de campos de order_pdf.ts — ningún
// mecanismo nuevo.

export type StockPdfMeta = {
  // Texto libre que describe el filtro/búsqueda aplicados (para el
  // encabezado del PDF), mismo criterio que CustomersPdfMeta.filterSummary.
  filterSummary: string
  generatedAt: Date
  total: number
}

const NBSP_DASH = '—'

const PRODUCT_TYPE_LABELS: Record<AdminStockExportRow['product_type'], string> = {
  tshirt: 'Camiseta',
  cap: 'Gorra',
  combo: 'Combo',
}

// '#RRGGBB' -> [r,g,b] (0-255) para doc.setFillColor — misma función que ya
// usa lib/pdf/order_pdf.ts (jsPDF no acepta strings CSS, y no hay un módulo
// de utilidades de PDF compartido en este proyecto: cada generador la trae
// consigo, mismo criterio ya establecido entre order_pdf.ts/pqrsf_pdf.ts).
function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim()
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean
  const value = parseInt(full, 16) || 0
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

function statusLabel(row: AdminStockExportRow): { text: string; color: [number, number, number] } {
  if (!row.is_managed) return { text: 'No gestionado', color: [156, 163, 175] }
  if (row.is_out_of_stock) return { text: 'Agotado', color: [185, 28, 28] }
  if (row.is_low_stock) return { text: `Últimas unidades · ${row.available}`, color: [161, 98, 7] }
  return { text: `Disponible · ${row.available}`, color: [21, 128, 61] }
}

type Column = {
  key: string
  label: string
  width: number
  align: 'left' | 'right' | 'center'
}

// Suma exacta = contentWidth (269mm en A4 apaisado con margen 14mm).
// "Estado" es la más ancha (46mm): el texto más largo posible ahí es
// "Últimas unidades · NN" — verificado visualmente que con menos ancho
// (30mm, primer intento) el número quedaba cortado (ver bugfix: columna
// Estado ensanchada a costa de Producto/Referencia, que rara vez necesitan
// tanto espacio — una referencia siempre es corta, "MDC-0000").
const COLUMNS: Column[] = [
  { key: 'product', label: 'Producto', width: 79, align: 'left' },
  { key: 'reference', label: 'Referencia', width: 20, align: 'left' },
  { key: 'type', label: 'Tipo', width: 18, align: 'left' },
  { key: 'color', label: 'Color', width: 30, align: 'left' },
  { key: 'size', label: 'Talla', width: 14, align: 'center' },
  { key: 'price', label: 'Precio', width: 22, align: 'right' },
  { key: 'available', label: 'Disponible', width: 20, align: 'right' },
  { key: 'reserved', label: 'Reservado', width: 20, align: 'right' },
  { key: 'status', label: 'Estado', width: 46, align: 'left' },
]

export async function buildStockPdf(rows: AdminStockExportRow[], meta: StockPdfMeta): Promise<Uint8Array> {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' })

  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const marginX = 14
  const marginTop = 16
  const marginBottom = 14
  const contentWidth = pageWidth - marginX * 2

  const columnX: number[] = []
  {
    let x = marginX
    for (const col of COLUMNS) {
      columnX.push(x)
      x += col.width
    }
  }

  const rowHeight = 8
  const headerHeight = 9
  const padX = 2

  let y = marginTop

  function setText(size: number, bold: boolean, rgb: [number, number, number]) {
    doc.setFont('helvetica', bold ? 'bold' : 'normal')
    doc.setFontSize(size)
    doc.setTextColor(rgb[0], rgb[1], rgb[2])
  }

  function cellX(colIndex: number, align: Column['align'], width: number): number {
    if (align === 'right') return columnX[colIndex] + width - padX
    if (align === 'center') return columnX[colIndex] + width / 2
    return columnX[colIndex] + padX
  }

  function drawDocHeader() {
    setText(15, true, [17, 17, 17])
    doc.text('Stock — Madcarmo', marginX, y)
    y += 6
    setText(9, false, [90, 90, 90])
    doc.text(`Filtro: ${meta.filterSummary}`, marginX, y)
    y += 4.5
    // timeZone explícito (America/Bogota, UTC-5 fijo, sin horario de
    // verano — ver lib/utils/bogota_time.ts) — sin esto, toLocaleString usa
    // la zona horaria del entorno donde corre Node (el servidor, casi
    // nunca Bogotá en producción), no la del admin ni la oficial de
    // Madcarmo. Se mantiene Intl/toLocaleString (no bogotaParts de
    // bogota_time.ts) porque ese helper produce un formato distinto
    // (sin ceros a la izquierda, con segundos, "AM"/"PM") al que ya usa
    // este PDF — acá solo hacía falta fijar la zona horaria, no cambiar el
    // formato visual.
    const dateStr = meta.generatedAt.toLocaleString('es-CO', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'America/Bogota',
    })
    doc.text(`${rows.length} fila${rows.length === 1 ? '' : 's'} de stock · Generado: ${dateStr}`, marginX, y)
    y += 7
  }

  function drawTableHeader() {
    doc.setFillColor(243, 244, 246)
    doc.rect(marginX, y, contentWidth, headerHeight, 'F')
    setText(8.5, true, [55, 65, 81])
    COLUMNS.forEach((col, i) => {
      doc.text(col.label, cellX(i, col.align, col.width), y + headerHeight - 3, { align: col.align })
    })
    y += headerHeight
    doc.setDrawColor(209, 213, 219)
    doc.line(marginX, y, marginX + contentWidth, y)
  }

  function ensureRowSpace() {
    if (y + rowHeight > pageHeight - marginBottom) {
      doc.addPage()
      y = marginTop
      drawTableHeader()
    }
  }

  function truncate(value: string, width: number): string {
    setText(8.5, false, [17, 17, 17])
    return doc.splitTextToSize(value, width - padX * 2)[0] ?? value
  }

  function drawRow(row: AdminStockExportRow, index: number) {
    if (index % 2 === 1) {
      doc.setFillColor(250, 250, 250)
      doc.rect(marginX, y, contentWidth, rowHeight, 'F')
    }

    const textY = y + rowHeight - 2.8
    const status = statusLabel(row)

    // Producto
    setText(8.5, true, [17, 17, 17])
    doc.text(truncate(row.product_name, COLUMNS[0].width), cellX(0, 'left', COLUMNS[0].width), textY)

    // Referencia
    setText(8, false, [90, 90, 90])
    doc.text(truncate(row.product_reference, COLUMNS[1].width), cellX(1, 'left', COLUMNS[1].width), textY)

    // Tipo
    setText(8.5, false, [55, 65, 81])
    doc.text(PRODUCT_TYPE_LABELS[row.product_type], cellX(2, 'left', COLUMNS[2].width), textY)

    // Color (círculo + nombre) — mismo mecanismo que variantBlock en
    // order_pdf.ts, adaptado a una sola línea de tabla.
    if (row.color) {
      const dotX = cellX(3, 'left', COLUMNS[3].width) + 1.2
      const dotY = textY - 1.1
      const [r, g, b] = hexToRgb(getColorValue(row.color))
      doc.setFillColor(r, g, b)
      doc.setDrawColor(180, 180, 180)
      doc.circle(dotX, dotY, 1.3, 'FD')
      setText(8, false, [55, 65, 81])
      doc.text(truncate(formatColorName(row.color), COLUMNS[3].width - 4), dotX + 2.6, textY)
    } else {
      setText(8, false, [156, 163, 175])
      doc.text(NBSP_DASH, cellX(3, 'left', COLUMNS[3].width), textY)
    }

    // Talla
    setText(8.5, false, [55, 65, 81])
    doc.text(row.size ?? NBSP_DASH, cellX(4, 'center', COLUMNS[4].width), textY, { align: 'center' })

    // Precio
    setText(8.5, true, [17, 17, 17])
    doc.text(formatMoney(row.price), cellX(5, 'right', COLUMNS[5].width), textY, { align: 'right' })

    // Disponible
    setText(8.5, false, [55, 65, 81])
    doc.text(row.available != null ? String(row.available) : NBSP_DASH, cellX(6, 'right', COLUMNS[6].width), textY, { align: 'right' })

    // Reservado
    doc.text(row.reserved != null ? String(row.reserved) : NBSP_DASH, cellX(7, 'right', COLUMNS[7].width), textY, { align: 'right' })

    // Estado
    setText(8, true, status.color)
    doc.text(truncate(status.text, COLUMNS[8].width), cellX(8, 'left', COLUMNS[8].width), textY)

    y += rowHeight
    doc.setDrawColor(235, 235, 235)
    doc.line(marginX, y, marginX + contentWidth, y)
  }

  drawDocHeader()
  drawTableHeader()

  if (rows.length === 0) {
    setText(10, false, [120, 120, 120])
    doc.text('No hay stock para los filtros seleccionados.', marginX, y + 6)
  } else {
    rows.forEach((row, index) => {
      ensureRowSpace()
      drawRow(row, index)
    })
  }

  // doc.output('arraybuffer') funciona en Node (a diferencia de doc.save()).
  return new Uint8Array(doc.output('arraybuffer') as ArrayBuffer)
}
