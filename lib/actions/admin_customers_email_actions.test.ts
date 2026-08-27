import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '@/lib/errors/app_error'

// queueCustomerEmailAction: Admin -> Clientes -> Acciones -> "Enviar
// Correos". En esta fase NO envía nada. Estos tests fijan ese contrato:
//   - requiere admin (requireAdmin antes de nada);
//   - valida server-side los segmentos (>= 1, solo los conocidos);
//   - NO importa/llama a MailerLite ni a Resend;
//   - responde { queued: false } sin efectos secundarios.
const { requireAdminMock } = vi.hoisted(() => ({ requireAdminMock: vi.fn() }))
const mailerliteMod = vi.hoisted(() => ({ sync: vi.fn() }))
const resendMod = vi.hoisted(() => ({ send: vi.fn() }))

vi.mock('@/lib/auth/require_admin', () => ({ requireAdmin: requireAdminMock }))
// Si la acción llegara a importar estos módulos, el test fallaría en las
// aserciones de abajo (nunca deben invocarse en esta fase).
vi.mock('@/lib/newsletter/mailerlite_client', () => ({
  syncNewsletterSubscriberToMailerLite: mailerliteMod.sync,
}))
vi.mock('@/lib/email/resend_client', () => ({ sendEmail: resendMod.send, resend: { emails: { send: resendMod.send } } }))

const { queueCustomerEmailAction } = await import('./admin_customers_email_actions')

beforeEach(() => {
  requireAdminMock.mockResolvedValue({ id: 'admin-1' })
})

afterEach(() => {
  vi.clearAllMocks()
})

describe('queueCustomerEmailAction', () => {
  it('un no-admin no puede ejecutarla (requireAdmin lanza)', async () => {
    requireAdminMock.mockRejectedValue(new AppError('No autorizado', 'FORBIDDEN', 403))

    const result = await queueCustomerEmailAction({ segments: ['abandoned_cart'] })

    expect(result).toEqual({ success: false, error: 'No autorizado' })
  })

  it('sin segmentos -> error de validación, no procesa', async () => {
    const result = await queueCustomerEmailAction({ segments: [] })

    expect(result).toEqual({ success: false, error: 'Selecciona al menos un segmento.' })
  })

  it('un segmento -> queued:false, eco de los segmentos y mensaje de "no habilitado"', async () => {
    const result = await queueCustomerEmailAction({ segments: ['abandoned_cart'] })

    expect(result).toMatchObject({ success: true, queued: false, segments: ['abandoned_cart'] })
    if (result.success) expect(result.message).toMatch(/todavía no están habilitados/i)
  })

  it('ambos segmentos -> queued:false con los dos', async () => {
    const result = await queueCustomerEmailAction({
      segments: ['purchased_no_account', 'abandoned_cart'],
    })

    expect(result).toMatchObject({ success: true, queued: false })
    if (result.success) {
      expect(result.segments.sort()).toEqual(['abandoned_cart', 'purchased_no_account'])
    }
  })

  it('segmento desconocido -> se rechaza (no se ignora en silencio)', async () => {
    const result = await queueCustomerEmailAction({
      segments: ['abandoned_cart', 'promo_random' as unknown as 'abandoned_cart'],
    })

    expect(result).toEqual({ success: false, error: 'Segmento no válido.' })
  })

  it('NUNCA llama a MailerLite ni a Resend', async () => {
    await queueCustomerEmailAction({ segments: ['abandoned_cart', 'purchased_no_account'] })

    expect(mailerliteMod.sync).not.toHaveBeenCalled()
    expect(resendMod.send).not.toHaveBeenCalled()
  })
})
