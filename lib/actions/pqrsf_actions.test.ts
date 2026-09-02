import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '@/lib/errors/app_error'

// submitPqrsfAction / updatePqrsfStatusAction. Se mockean todos los
// límites: creación en Supabase (create_pqrsf), correo Resend, suscripción
// al newsletter, sesión y requireAdmin. Ningún test hace red real.
const {
  requireAdminMock,
  createPqrsfMock,
  updatePqrsfStatusMock,
  getPqrsfStatusLookupMock,
  getAdminPqrsfDetailMock,
  respondPqrsfMock,
  sendPqrsfConfirmationEmailMock,
  sendPqrsfResponseEmailMock,
  sendPqrsfCreatedAdminNotificationsMock,
  subscribeEmailToNewsletterMock,
  getUserMock,
  revalidatePathMock,
  withIpRateLimitMock,
  checkRateLimitMock,
} = vi.hoisted(() => ({
  requireAdminMock: vi.fn(),
  createPqrsfMock: vi.fn(),
  updatePqrsfStatusMock: vi.fn(),
  getPqrsfStatusLookupMock: vi.fn(),
  getAdminPqrsfDetailMock: vi.fn(),
  respondPqrsfMock: vi.fn(),
  sendPqrsfConfirmationEmailMock: vi.fn(),
  sendPqrsfResponseEmailMock: vi.fn(),
  sendPqrsfCreatedAdminNotificationsMock: vi.fn(),
  subscribeEmailToNewsletterMock: vi.fn(),
  getUserMock: vi.fn(),
  revalidatePathMock: vi.fn(),
  withIpRateLimitMock: vi.fn(),
  checkRateLimitMock: vi.fn(),
}))

vi.mock('next/cache', () => ({ revalidatePath: revalidatePathMock }))
vi.mock('@/lib/security/rate_limit', () => ({
  withIpRateLimit: withIpRateLimitMock,
  checkRateLimit: checkRateLimitMock,
  RATE_LIMITED_MESSAGE: 'Demasiados intentos en poco tiempo. Espera unos minutos e inténtalo de nuevo.',
}))
vi.mock('@/lib/auth/require_admin', () => ({ requireAdmin: requireAdminMock }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({ auth: { getUser: getUserMock } })),
}))
vi.mock('@/lib/services/pqrsf_service', () => ({
  createPqrsf: createPqrsfMock,
  updatePqrsfStatus: updatePqrsfStatusMock,
  getPqrsfStatusLookup: getPqrsfStatusLookupMock,
  getAdminPqrsfDetail: getAdminPqrsfDetailMock,
  respondPqrsf: respondPqrsfMock,
}))
vi.mock('@/lib/email/pqrsf_email_service', () => ({
  sendPqrsfConfirmationEmail: sendPqrsfConfirmationEmailMock,
  sendPqrsfResponseEmail: sendPqrsfResponseEmailMock,
}))
vi.mock('@/lib/notifications/pqrsf_notifications_service', () => ({
  sendPqrsfCreatedAdminNotifications: sendPqrsfCreatedAdminNotificationsMock,
}))
vi.mock('@/lib/services/newsletter_service', () => ({
  subscribeEmailToNewsletter: subscribeEmailToNewsletterMock,
}))

const { submitPqrsfAction, updatePqrsfStatusAction, lookupPqrsfAction, respondPqrsfAction } =
  await import('./pqrsf_actions')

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
  createPqrsfMock.mockResolvedValue({ id: 'pqrsf-1', radicado: 'PQRSF-MDC-0001' })
  sendPqrsfConfirmationEmailMock.mockResolvedValue({ ok: true })
  sendPqrsfCreatedAdminNotificationsMock.mockResolvedValue(undefined)
  subscribeEmailToNewsletterMock.mockResolvedValue({ ok: true, alreadySubscribed: false })
  requireAdminMock.mockResolvedValue({ id: 'admin-1' })
  respondPqrsfMock.mockResolvedValue(undefined)
  getAdminPqrsfDetailMock.mockResolvedValue({
    id: 'pqrsf-1',
    radicado: 'PQRSF-MDC-0001',
    case_type: 'reclamo',
    subject: 'Falta un producto',
    email: 'juan@example.com',
    response_message: 'Resolvimos tu caso enviando el producto faltante.',
  })
  sendPqrsfResponseEmailMock.mockResolvedValue({ ok: true })
  withIpRateLimitMock.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 })
  checkRateLimitMock.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 })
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
      })
    )
    expect(sendPqrsfConfirmationEmailMock).toHaveBeenCalledWith(
      'juan@example.com',
      expect.objectContaining({ radicado: 'PQRSF-MDC-0001', caseTypeLabel: 'Reclamo' })
    )
    expect(result).toEqual({ radicado: 'PQRSF-MDC-0001', emailWarning: undefined })
  })

  it('no suscribe al newsletter si el checkbox no está marcado', async () => {
    await submitPqrsfAction({}, formDataOf({ newsletterOptIn: 'false' }))
    expect(subscribeEmailToNewsletterMock).not.toHaveBeenCalled()
  })

  it('notifica a los administradores con el id de la PQRSF recién creada', async () => {
    await submitPqrsfAction({}, formDataOf())
    expect(sendPqrsfCreatedAdminNotificationsMock).toHaveBeenCalledWith('pqrsf-1')
  })

  it('suscribe al newsletter si el checkbox está marcado, de forma independiente a la PQRSF', async () => {
    subscribeEmailToNewsletterMock.mockResolvedValue({ ok: false, error: 'MailerLite caído' })

    const result = await submitPqrsfAction({}, formDataOf({ newsletterOptIn: 'true' }))

    expect(subscribeEmailToNewsletterMock).toHaveBeenCalledWith('juan@example.com', 'Juan David Pérez', null)
    // El fallo de la suscripción NO afecta el resultado de la PQRSF.
    expect(result.radicado).toBe('PQRSF-MDC-0001')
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

    expect(result.radicado).toBe('PQRSF-MDC-0001')
    expect(result.emailWarning).toBeDefined()
    expect(result.error).toBeUndefined()
  })

  it('si create_pqrsf lanza, devuelve error y NO un radicado (el formulario no se borra)', async () => {
    createPqrsfMock.mockRejectedValue(new AppError('DB caída', 'DB_DOWN'))

    const result = await submitPqrsfAction({}, formDataOf())

    expect(result.radicado).toBeUndefined()
    expect(result.error).toBeDefined()
    expect(sendPqrsfConfirmationEmailMock).not.toHaveBeenCalled()
    expect(sendPqrsfCreatedAdminNotificationsMock).not.toHaveBeenCalled()
  })

  it('un fallo notificando a administradores NO rompe la PQRSF ya guardada', async () => {
    sendPqrsfCreatedAdminNotificationsMock.mockRejectedValue(new Error('Resend caído'))

    // submitPqrsfAction hace `await` de la notificación: si rechazara sin
    // control, el catch general devolvería `error` en vez de `radicado`. El
    // servicio real nunca lanza; este test documenta que aún si lo hiciera,
    // el radicado debe llegar igual.
    const result = await submitPqrsfAction({}, formDataOf())

    expect(result.radicado).toBe('PQRSF-MDC-0001')
    expect(result.error).toBeUndefined()
  })
})

describe('rate limiting (Fase 1 · H3)', () => {
  it('submitPqrsfAction bloqueado por rate limit -> error, no crea la PQRSF', async () => {
    withIpRateLimitMock.mockResolvedValue({ allowed: false, retryAfterSeconds: 120 })

    const result = await submitPqrsfAction({}, formDataOf())

    expect(withIpRateLimitMock).toHaveBeenCalledWith('pqrsf-create', 5, 3600)
    expect(createPqrsfMock).not.toHaveBeenCalled()
    expect('error' in result && result.error).toContain('Demasiados intentos')
  })

  it('lookupPqrsfAction bloqueado por rate limit -> error, no consulta la base', async () => {
    withIpRateLimitMock.mockResolvedValue({ allowed: false, retryAfterSeconds: 120 })

    const result = await lookupPqrsfAction('1020304050', 'PQRSF-MDC-0001')

    expect(withIpRateLimitMock).toHaveBeenCalledWith('pqrsf-lookup', 10, 600)
    expect(getPqrsfStatusLookupMock).not.toHaveBeenCalled()
    expect('error' in result && result.error).toContain('Demasiados intentos')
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

  it('propaga el error si updatePqrsfStatus rechaza un retroceso de estado', async () => {
    updatePqrsfStatusMock.mockRejectedValue(
      new AppError('No se puede retroceder ni saltar el estado de una PQRSF', 'INVALID_PQRSF_STATUS_TRANSITION')
    )

    const result = await updatePqrsfStatusAction('pqrsf-1', 'recibida')

    expect(result.error).toContain('retroceder')
    expect(revalidatePathMock).not.toHaveBeenCalled()
  })
})

describe('lookupPqrsfAction', () => {
  it('con identificación + radicado correctos devuelve la PQRSF', async () => {
    const pqrsf = {
      radicado: 'PQRSF-MDC-0001',
      case_type: 'reclamo',
      reason: 'Pedido incompleto',
      subject: 'Falta un producto',
      details: 'Detalle del caso.',
      status: 'en_revision',
      created_at: '2026-08-03T12:00:00Z',
      updated_at: '2026-08-05T12:00:00Z',
    }
    getPqrsfStatusLookupMock.mockResolvedValue(pqrsf)

    const result = await lookupPqrsfAction('  1020304050 ', ' pqrsf-mdc-0001 ')

    // Normaliza a mayúsculas (igual que la RPC) y recorta espacios.
    expect(getPqrsfStatusLookupMock).toHaveBeenCalledWith('1020304050', 'PQRSF-MDC-0001')
    expect(result).toEqual({ pqrsf })
  })

  it('sin match devuelve el mensaje genérico (no distingue "no existe" de "ajena")', async () => {
    getPqrsfStatusLookupMock.mockResolvedValue(null)

    const result = await lookupPqrsfAction('0000', 'PQRSF-MDC-0001')

    expect('error' in result && result.error).toContain('No encontramos una PQRSF')
  })

  it('exige el número de identificación', async () => {
    const result = await lookupPqrsfAction('   ', 'PQRSF-MDC-0001')
    expect(getPqrsfStatusLookupMock).not.toHaveBeenCalled()
    expect('error' in result && result.error).toContain('identificación')
  })

  it('exige el número de radicado', async () => {
    const result = await lookupPqrsfAction('1020304050', '  ')
    expect(getPqrsfStatusLookupMock).not.toHaveBeenCalled()
    expect('error' in result && result.error).toContain('radicado')
  })

  it('un radicado con formato inválido no toca la base y devuelve el mensaje genérico', async () => {
    const result = await lookupPqrsfAction('1020304050', 'ABC-123')
    expect(getPqrsfStatusLookupMock).not.toHaveBeenCalled()
    expect('error' in result && result.error).toContain('No encontramos una PQRSF')
  })

  it('acepta radicados históricos con el prefijo antiguo PQRS-MDC-', async () => {
    getPqrsfStatusLookupMock.mockResolvedValue(null)
    await lookupPqrsfAction('1020304050', 'pqrs-mdc-0001')
    expect(getPqrsfStatusLookupMock).toHaveBeenCalledWith('1020304050', 'PQRS-MDC-0001')
  })

  it('un error inesperado del servicio se devuelve como mensaje genérico', async () => {
    getPqrsfStatusLookupMock.mockRejectedValue(new Error('Postgres caído'))

    const result = await lookupPqrsfAction('1020304050', 'PQRSF-MDC-0001')

    expect('error' in result && result.error).toContain('Inténtalo de nuevo')
  })
})

describe('respondPqrsfAction', () => {
  it('guarda la respuesta (respondPqrsf), envía el correo y revalida', async () => {
    const result = await respondPqrsfAction('pqrsf-1', '  Resolvimos tu caso enviando el faltante.  ')

    expect(requireAdminMock).toHaveBeenCalledTimes(1)
    expect(respondPqrsfMock).toHaveBeenCalledWith('pqrsf-1', 'Resolvimos tu caso enviando el faltante.')
    expect(sendPqrsfResponseEmailMock).toHaveBeenCalledWith(
      'juan@example.com',
      expect.objectContaining({ radicado: 'PQRSF-MDC-0001', caseTypeLabel: 'Reclamo' })
    )
    expect(revalidatePathMock).toHaveBeenCalledWith('/admin/pqrsf/pqrsf-1')
    expect(result).toEqual({ emailWarning: undefined })
  })

  it('rechaza una respuesta vacía / demasiado corta sin tocar la base', async () => {
    const result = await respondPqrsfAction('pqrsf-1', '   ')

    expect(respondPqrsfMock).not.toHaveBeenCalled()
    expect(result.error).toBeDefined()
  })

  it('si el correo falla, la respuesta YA guardada no se revierte: emailWarning, sin error', async () => {
    sendPqrsfResponseEmailMock.mockResolvedValue({ ok: false, error: 'Resend 500' })

    const result = await respondPqrsfAction('pqrsf-1', 'Una respuesta suficientemente larga.')

    expect(respondPqrsfMock).toHaveBeenCalled()
    expect(result.error).toBeUndefined()
    expect(result.emailWarning).toBeDefined()
  })

  it('propaga el error si respondPqrsf rechaza (p. ej. no está "en_revision")', async () => {
    respondPqrsfMock.mockRejectedValue(
      new AppError('Solo puedes responder una PQRSF que esté En revisión', 'PQRSF_NOT_IN_REVIEW')
    )

    const result = await respondPqrsfAction('pqrsf-1', 'Una respuesta suficientemente larga.')

    expect(result.error).toContain('En revisión')
  })
})
