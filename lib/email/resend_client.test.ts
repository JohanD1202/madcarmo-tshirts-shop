import { afterEach, describe, expect, it, vi } from 'vitest'
import { getEmailFrom } from './resend_client'

// Remitente compartido por TODOS los correos transaccionales (confirmación
// de pedido, aviso al admin, cambios de estado, PQRSF, devoluciones...). No
// envía nada: solo verifica que el valor de RESEND_FROM_EMAIL llegue a
// Resend con el formato `Name <email@dominio>` aunque el entorno lo entregue
// con comillas literales.
describe('getEmailFrom', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('deja intacto un valor ya bien formado', () => {
    vi.stubEnv('RESEND_FROM_EMAIL', 'MADCARMO <MADCARMO@madcarmo.com>')
    expect(getEmailFrom()).toBe('MADCARMO <MADCARMO@madcarmo.com>')
  })

  it('quita comillas dobles literales que envuelven el valor', () => {
    vi.stubEnv('RESEND_FROM_EMAIL', '"MADCARMO <MADCARMO@madcarmo.com>"')
    expect(getEmailFrom()).toBe('MADCARMO <MADCARMO@madcarmo.com>')
  })

  it('quita comillas simples literales que envuelven el valor', () => {
    vi.stubEnv('RESEND_FROM_EMAIL', "'MADCARMO <MADCARMO@madcarmo.com>'")
    expect(getEmailFrom()).toBe('MADCARMO <MADCARMO@madcarmo.com>')
  })

  it('quita espacios exteriores, también alrededor de las comillas', () => {
    vi.stubEnv('RESEND_FROM_EMAIL', '   MADCARMO <MADCARMO@madcarmo.com>  ')
    expect(getEmailFrom()).toBe('MADCARMO <MADCARMO@madcarmo.com>')
    vi.stubEnv('RESEND_FROM_EMAIL', '  " MADCARMO <MADCARMO@madcarmo.com> "  ')
    expect(getEmailFrom()).toBe('MADCARMO <MADCARMO@madcarmo.com>')
  })

  it('usa la dirección de pruebas de Resend si la variable falta o queda vacía', () => {
    vi.stubEnv('RESEND_FROM_EMAIL', undefined)
    expect(getEmailFrom()).toBe('onboarding@resend.dev')
    vi.stubEnv('RESEND_FROM_EMAIL', '')
    expect(getEmailFrom()).toBe('onboarding@resend.dev')
    vi.stubEnv('RESEND_FROM_EMAIL', '   ')
    expect(getEmailFrom()).toBe('onboarding@resend.dev')
    vi.stubEnv('RESEND_FROM_EMAIL', '""')
    expect(getEmailFrom()).toBe('onboarding@resend.dev')
  })

  it('no "arregla" valores mal formados por otras razones: Resend los sigue rechazando visiblemente', () => {
    // Comillas desparejadas: no son un par envolvente, se dejan tal cual.
    vi.stubEnv('RESEND_FROM_EMAIL', '"MADCARMO <MADCARMO@madcarmo.com>\'')
    expect(getEmailFrom()).toBe('"MADCARMO <MADCARMO@madcarmo.com>\'')
    // Sin dirección: no se inventa una ni se cae al remitente por defecto.
    vi.stubEnv('RESEND_FROM_EMAIL', '"MADCARMO"')
    expect(getEmailFrom()).toBe('MADCARMO')
    // Solo se quita UN par de comillas, no se limpian comillas anidadas.
    vi.stubEnv('RESEND_FROM_EMAIL', '""MADCARMO <MADCARMO@madcarmo.com>""')
    expect(getEmailFrom()).toBe('"MADCARMO <MADCARMO@madcarmo.com>"')
  })
})
