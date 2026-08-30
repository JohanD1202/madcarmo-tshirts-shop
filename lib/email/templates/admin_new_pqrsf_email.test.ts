import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { renderAdminNewPqrsfEmail } from './admin_new_pqrsf_email'

// Correo a administradores por una PQRSF nueva (FASE 16 / FASE 17). No se
// prueba el envío (Resend): solo que el HTML lleva la información clave y que
// el botón "Ver PQRSF" apunta al DETALLE específico (/admin/pqrsf/[id]), no a
// la lista.

const DATA = {
  id: 'abc-123',
  radicado: 'PQRSF-MDC-0007',
  fullName: 'Juan David Pérez',
  caseTypeLabel: 'Reclamo',
  reason: 'Pedido incompleto',
  subject: 'Falta un producto de mi pedido',
  createdAtLabel: '03 Ago 2026 · 10:32',
}

describe('renderAdminNewPqrsfEmail', () => {
  const originalSiteUrl = process.env.NEXT_PUBLIC_SITE_URL

  beforeEach(() => {
    process.env.NEXT_PUBLIC_SITE_URL = 'https://madcarmo.com'
  })
  afterEach(() => {
    process.env.NEXT_PUBLIC_SITE_URL = originalSiteUrl
  })

  it('anuncia "Nueva PQRSF recibida" con el radicado en el asunto', () => {
    const { subject, html } = renderAdminNewPqrsfEmail(DATA)
    expect(subject).toContain('PQRSF-MDC-0007')
    expect(html).toContain('Nueva PQRSF recibida')
  })

  it('incluye radicado, cliente, tipo de caso, motivo, asunto y fecha de creación', () => {
    const { html } = renderAdminNewPqrsfEmail(DATA)
    expect(html).toContain('PQRSF-MDC-0007')
    expect(html).toContain('Juan David Pérez')
    expect(html).toContain('Reclamo')
    expect(html).toContain('Pedido incompleto')
    expect(html).toContain('Falta un producto de mi pedido')
    expect(html).toContain('03 Ago 2026 · 10:32')
  })

  it('el botón "Ver PQRSF" apunta al detalle específico', () => {
    const { html } = renderAdminNewPqrsfEmail(DATA)
    expect(html).toContain('Ver PQRSF')
    expect(html).toContain('https://madcarmo.com/admin/pqrsf/abc-123')
  })
})
