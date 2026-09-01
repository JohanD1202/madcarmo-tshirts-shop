import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PqrsfPdfData } from '@/types/database'

// Mock de jsPDF: no se prueba el binario del PDF, solo que downloadPqrsfPdf
// (lib/pdf/pqrsf_pdf.ts) escribe la información correcta y descarga el archivo
// con el nombre `{radicado}.pdf`. Mismo enfoque que tendría un test de
// order_pdf.ts.
const textCalls: string[] = []
let savedFilename: string | null = null

class FakeJsPDF {
  internal = { pageSize: { getWidth: () => 210, getHeight: () => 297 } }
  setFont() {}
  setFontSize() {}
  setTextColor() {}
  setDrawColor() {}
  line() {}
  addPage() {}
  splitTextToSize(value: string) {
    return String(value).split('\n')
  }
  text(value: string) {
    textCalls.push(value)
  }
  save(filename: string) {
    savedFilename = filename
  }
}

vi.mock('jspdf', () => ({ jsPDF: FakeJsPDF }))

const { downloadPqrsfPdf } = await import('./pqrsf_pdf')

const DATA: PqrsfPdfData = {
  radicado: 'PQRSF-MDC-0007',
  case_type: 'reclamo',
  reason: 'Pedido incompleto',
  subject: 'Falta un producto',
  details: 'Pedí dos camisetas y llegó solo una.',
  status: 'en_revision',
  created_at: '2026-08-03T15:32:00Z',
  updated_at: '2026-08-05T19:15:00Z',
}

beforeEach(() => {
  textCalls.length = 0
  savedFilename = null
})
afterEach(() => {
  vi.clearAllMocks()
})

describe('downloadPqrsfPdf', () => {
  it('descarga el archivo como `{radicado}.pdf`', async () => {
    await downloadPqrsfPdf(DATA)
    expect(savedFilename).toBe('PQRSF-MDC-0007.pdf')
  })

  it('incluye el encabezado, el radicado y los datos del caso', async () => {
    await downloadPqrsfPdf(DATA)
    const joined = textCalls.join('\n')
    expect(joined).toContain('MADCARMO')
    expect(joined).toContain('INFORMACIÓN DE LA PQRSF')
    expect(joined).toContain('PQRSF-MDC-0007')
    expect(joined).toContain('Reclamo') // etiqueta, no el slug
    expect(joined).toContain('Pedido incompleto')
    expect(joined).toContain('Falta un producto')
    expect(joined).toContain('En revisión') // etiqueta del estado
  })

  it('muestra fechas de creación/actualización y días hábiles transcurridos', async () => {
    await downloadPqrsfPdf(DATA)
    const joined = textCalls.join('\n')
    expect(joined).toContain('Fecha de creación')
    expect(joined).toContain('Fecha de actualización')
    expect(joined).toContain('Días hábiles transcurridos')
    expect(joined).toContain('Plazo máximo (antes de)')
  })
})
