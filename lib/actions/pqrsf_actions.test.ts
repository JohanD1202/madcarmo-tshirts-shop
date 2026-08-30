import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '@/lib/errors/app_error'

// submitPqrsfAction / updatePqrsfStatusAction. Se mockean todos los
// límites: creación en Supabase (create_pqrsf), correo Resend, suscripción
// al newsletter, sesión y requireAdmin. Ningún test hace red real.
const {
  requireAdminMock,
  createPqrsfMock,
  updatePqrsfStatusMock,
  sendPqrsfConfirmationEmailMock,
  subscribeEmailToNewsletterMock,
  getUserMock,
  revalidatePathMock,
} = vi.hoisted(() => ({
  requireAdminMock: vi.fn(),
  createPqrsfMock: vi.fn(),
  updatePqrsfStatusMock: vi.fn(),
  sendPqrsfConfirmationEmailMock: vi.fn(),
  subscribeEmailToNewsletterMock: vi.fn(),
  getUserMock: vi.fn(),
  revalidatePathMock: vi.fn(),
}))

vi.mock('next/cache', () => ({ revalidatePath: revalidatePathMock }))
vi.mock('@/lib/auth/require_admin', () => ({ requireAdmin: requireAdminMock }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({ auth: { getUser: getUserMock } })),
}))
vi.mock('@/lib/services/pqrsf_service', () => ({
  createPqrsf: createPqrsfMock,
  updatePqrsfStatus: updatePqrsfStatusMock,
}))
vi.mock('@/lib/email/pqrsf_email_service', () => ({
  sendPqrsfConfirmationEmail: sendPqrsfConfirmationEmailMock,
}))
vi.mock('@/lib/services/newsletter_service', () => ({
  subscribeEmailToNewsletter: subscribeEmailToNewsletterMock,
}))

const { submitPqrsfAction, updatePqrsfStatusAction } = await import('./pqrsf_actions')

const VALID_FIELDS: Record<string, string> = {
  fullName: 'Juan David Pérez',
  documentType: 'CC',
  documentNumber: '1020304050',
  email: 'Juan@Example.com',
  phone: '3001234567',
  caseType: 'reclamo',
  reason: 'Pedido incompleto',
  subject: 'Falta un producto de mi pedido',
  details: 'Pedí dos camisetas y solo llegó una en el paquete.',
  acceptedTerms: 'true',
  newsletterOptIn: 'false',
}

function formDataOf(overrides: Record<string, string> = {}): FormData {
  const fd = new FormData()
  for (const [k, v] of Object.entries({ ...VALID_FIELDS, ...overrides })) fd.set(k, v)
  return fd
}

beforeEach(() => {
  getUserMock.mockResolvedValue({ data: { user: null } })
  createPqrsfMock.mockResolvedValue({ id: 'pqrsf-1', radicado: 'PQRS-MDC-0001' })
  sendPqrsfConfirmationEmailMock.mockResolvedValue({ ok: true })
  subscribeEmailToNewsletterMock.mockResolvedValue({ ok: true, alreadySubscribed: false })
  requireAdminMock.mockResolvedValue({ id: 'admin-1' })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.clearAllMocks()
})

describe('submitPqrsfAction — envío válido', () => {
  it('crea la PQRSF con datos normalizados, envía el correo y devuelve el radicado', async () => {
    const result = await submitPqrsfAction({}, formDataOf())

    expect(createPqrsfMock).toHaveBeenCalledTimes(1)
    expect(createPqrsfMock).toHaveBeenCalledWith(
      expect.objectContaining({
        fullName: 'Juan David Pérez',
        documentType: 'CC',
        email: 'juan@example.com', // minúsculas + trim
        caseType: 'reclamo',
        reason: 'Pedido incompleto',
        orderId: null,
      })
    )
    expect(sendPqrsfConfirmationEmailMock).toHaveBeenCalledWith(
      'juan@example.com',
      expect.objectContaining({ radicado: 'PQRS-MDC-0001', caseTypeLabel: 'Reclamo' })
    )
    expect(result).toEqual({ radicado: 'PQRS-MDC-0001', emailWarning: undefined })
  })

  it('no suscribe al newsletter si el checkbox no está marcado', async () => {
    await submitPqrsfAction({}, formDataOf({ newsletterOptIn: 'false' }))
    expect(subscribeEmailToNewsletterMock).not.toHaveBeenCalled()
  })

  it('suscribe al newsletter si el checkbox está marcado, de forma independiente a la PQRSF', async () => {
    subscribeEmailToNewsletterMock.mockResolvedValue({ ok: false, error: 'MailerLite caído' })

    const result = await submitPqrsfAction({}, formDataOf({ newsletterOptIn: 'true' }))

    expect(subscribeEmailToNewsletterMock).toHaveBeenCalledWith('juan@example.com', 'Juan David Pérez', null)
    // El fallo de la suscripción NO afecta el resultado de la PQRSF.
    expect(result.radicado).toBe('PQRS-MDC-0001')
    expect(result.error).toBeUndefined()
  })
})

describe('submitPqrsfAction — validación de servidor', () => {
  it('campos obligatorios vacíos: no crea nada y devuelve fieldErrors', async () => {
    const result = await submitPqrsfAction({}, formDataOf({ fullName: '', subject: '', details: '' }))

    expect(createPqrsfMock).not.toHaveBeenCalled()
    expect(result.error).toBeDefined()
    expect(result.fieldErrors?.fullName).toBeDefined()
    expect(result.fieldErrors?.subject).toBeDefined()
    expect(result.fieldErrors?.details).toBeDefined()
  })

  it('email inválido: no crea nada', async () => {
    const result = await submitPqrsfAction({}, formDataOf({ email: 'no-es-email' }))
    expect(createPqrsfMock).not.toHaveBeenCalled()
    expect(result.fieldErrors?.email).toBeDefined()
  })

  it('tipo de caso inválido (incluido el viejo "PQRSDF"): no crea nada', async () => {
    const result = await submitPqrsfAction({}, formDataOf({ caseType: 'PQRSDF' }))
    expect(createPqrsfMock).not.toHaveBeenCalled()
    expect(result.fieldErrors?.caseType).toBeDefined()
  })

  it('motivo fuera de la lista: no crea nada', async () => {
    const result = await submitPqrsfAction({}, formDataOf({ reason: 'Motivo inventado' }))
    expect(createPqrsfMock).not.toHaveBeenCalled()
    expect(result.fieldErrors?.reason).toBeDefined()
  })

  it('tratamiento de datos no aceptado: no crea nada', async () => {
    const result = await submitPqrsfAction({}, formDataOf({ acceptedTerms: 'false' }))
    expect(createPqrsfMock).not.toHaveBeenCalled()
    expect(result.fieldErrors?.acceptedTerms).toBeDefined()
  })
})

describe('submitPqrsfAction — resiliencia', () => {
  it('si Resend falla, la PQRSF ya guardada NO se pierde: devuelve radicado + emailWarning, sin error', async () => {
    sendPqrsfConfirmationEmailMock.mockResolvedValue({ ok: false, error: 'Resend 500' })

    const result = await submitPqrsfAction({}, formDataOf())

    expect(result.radicado).toBe('PQRS-MDC-0001')
    expect(result.emailWarning).toBeDefined()
    expect(result.error).toBeUndefined()
  })

  it('si create_pqrsf lanza, devuelve error y NO un radicado (el formulario no se borra)', async () => {
    createPqrsfMock.mockRejectedValue(new AppError('DB caída', 'DB_DOWN'))

    const result = await submitPqrsfAction({}, formDataOf())

    expect(result.radicado).toBeUndefined()
    expect(result.error).toBeDefined()
    expect(sendPqrsfConfirmationEmailMock).not.toHaveBeenCalled()
  })
})

describe('updatePqrsfStatusAction', () => {
  it('exige admin y delega en updatePqrsfStatus, revalidando las rutas', async () => {
    const result = await updatePqrsfStatusAction('pqrsf-1', 'en_revision')

    expect(requireAdminMock).toHaveBeenCalledTimes(1)
    expect(updatePqrsfStatusMock).toHaveBeenCalledWith('pqrsf-1', 'en_revision')
    expect(revalidatePathMock).toHaveBeenCalledWith('/admin/pqrsf')
    expect(revalidatePathMock).toHaveBeenCalledWith('/admin/pqrsf/pqrsf-1')
    expect(result).toEqual({})
  })

  it('rechaza un estado inexistente sin tocar la base', async () => {
    const result = await updatePqrsfStatusAction('pqrsf-1', 'archivada' as never)

    expect(updatePqrsfStatusMock).not.toHaveBeenCalled()
    expect(result.error).toBeDefined()
  })

  it('si no es admin, no cambia nada', async () => {
    requireAdminMock.mockRejectedValue(new AppError('No autorizado', 'FORBIDDEN', 403))

    const result = await updatePqrsfStatusAction('pqrsf-1', 'cerrada')

    expect(updatePqrsfStatusMock).not.toHaveBeenCalled()
    expect(result.error).toBe('No autorizado')
  })
})
