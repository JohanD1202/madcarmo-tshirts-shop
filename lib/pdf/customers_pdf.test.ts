import { describe, expect, it } from 'vitest'
import type { AdminCustomerListItem } from '@/types/database'
import { buildCustomersPdf } from './customers_pdf'

// buildCustomersPdf corre en Node (doc.output('arraybuffer')) — es lo que
// permite generar el PDF server-side en /admin/clientes/pdf sin cargar la
// lista completa en el navegador.

const META = { filterSummary: 'Mostrar Todos', generatedAt: new Date('2026-08-27T10:00:00Z'), total: 0, truncated: false }

function customer(over: Partial<AdminCustomerListItem>): AdminCustomerListItem {
  return {
    id: 'x',
    full_name: 'Cliente Uno',
    email: 'uno@example.com',
    phone: '3001112222',
    role: 'customer',
    newsletter_subscribed: true,
    ...over,
  }
}

function isPdf(bytes: Uint8Array): boolean {
  // "%PDF-" en ASCII.
  return bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46
}

describe('buildCustomersPdf', () => {
  it('genera un PDF (cabecera %PDF) con una card por cliente', async () => {
    const bytes = await buildCustomersPdf(
      [customer({ id: 'a' }), customer({ id: 'b', full_name: 'Otro' })],
      { ...META, total: 2 }
    )

    expect(bytes).toBeInstanceOf(Uint8Array)
    expect(bytes.byteLength).toBeGreaterThan(500)
    expect(isPdf(bytes)).toBe(true)
  })

  it('muchos clientes -> varias páginas, ninguno truncado en silencio', async () => {
    const many = Array.from({ length: 120 }, (_, i) => customer({ id: `c-${i}`, email: `c${i}@example.com` }))

    const bytes = await buildCustomersPdf(many, { ...META, total: 120 })

    expect(isPdf(bytes)).toBe(true)
    // 120 cards a 2 por fila, ~5 filas por página -> claramente multipágina;
    // el objeto /Count del catálogo de páginas debe ser > 1.
    const text = Buffer.from(bytes).toString('latin1')
    const match = text.match(/\/Type\s*\/Pages[\s\S]*?\/Count\s+(\d+)/)
    expect(match).not.toBeNull()
    expect(Number(match?.[1])).toBeGreaterThan(1)
  })

  it('datos ausentes -> se dibuja "—" (no rompe la generación)', async () => {
    const bytes = await buildCustomersPdf(
      [customer({ id: 'z', full_name: null, phone: null, role: null, newsletter_subscribed: false })],
      { ...META, total: 1 }
    )

    expect(isPdf(bytes)).toBe(true)
  })

  it('0 clientes -> igual produce un PDF válido (el estado vacío lo decide la ruta con 409)', async () => {
    const bytes = await buildCustomersPdf([], META)
    expect(isPdf(bytes)).toBe(true)
  })
})
