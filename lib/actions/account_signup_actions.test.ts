import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '@/lib/errors/app_error'

// SEC-05 (auditoría de seguridad): cubre específicamente el rate limiting
// del registro de cuentas (por IP y por email, compartido entre las dos
// Server Actions del flujo), que se ejecuta antes de
// createOrResumeSignupAccount (el equivalente de este proyecto a
// `supabase.auth.signUp` — ver checkSignupRateLimit en
// account_signup_actions.ts). No cubre el resto del archivo más allá de lo
// tocado por SEC-05.

const {
  createOrResumeSignupAccountMock,
  issuePasswordVerificationCodeMock,
  verifyAndConsumePasswordCodeMock,
  sendPasswordVerificationCodeEmailMock,
  withIpRateLimitMock,
  checkRateLimitMock,
  updateUserByIdMock,
  createAdminClientMock,
} = vi.hoisted(() => {
  const updateUserByIdMock = vi.fn()
  return {
    createOrResumeSignupAccountMock: vi.fn(),
    issuePasswordVerificationCodeMock: vi.fn(),
    verifyAndConsumePasswordCodeMock: vi.fn(),
    sendPasswordVerificationCodeEmailMock: vi.fn(),
    withIpRateLimitMock: vi.fn(),
    checkRateLimitMock: vi.fn(),
    updateUserByIdMock,
    createAdminClientMock: vi.fn(() => ({ auth: { admin: { updateUserById: updateUserByIdMock } } })),
  }
})

vi.mock('@/lib/services/account_signup_service', () => ({
  createOrResumeSignupAccount: createOrResumeSignupAccountMock,
}))
vi.mock('@/lib/services/account_verification_service', () => ({
  issuePasswordVerificationCode: issuePasswordVerificationCodeMock,
  verifyAndConsumePasswordCode: verifyAndConsumePasswordCodeMock,
}))
vi.mock('@/lib/email/account_email_service', () => ({
  sendPasswordVerificationCodeEmail: sendPasswordVerificationCodeEmailMock,
}))
vi.mock('@/lib/security/rate_limit', () => ({
  withIpRateLimit: withIpRateLimitMock,
  checkRateLimit: checkRateLimitMock,
  RATE_LIMITED_MESSAGE: 'Demasiados intentos en poco tiempo. Espera unos minutos e inténtalo de nuevo.',
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: createAdminClientMock }))

const { requestSignupVerificationCodeAction, verifySignupCodeAction } = await import('./account_signup_actions')

const RATE_LIMITED_MESSAGE = 'Demasiados intentos en poco tiempo. Espera unos minutos e inténtalo de nuevo.'

function makeFormData(fields: Record<string, string>): FormData {
  const fd = new FormData()
  for (const [key, value] of Object.entries(fields)) fd.set(key, value)
  return fd
}

beforeEach(() => {
  vi.clearAllMocks()
  withIpRateLimitMock.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 })
  checkRateLimitMock.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 })
})

describe('requestSignupVerificationCodeAction — rate limiting (SEC-05)', () => {
  it('Caso A: registro legítimo sigue funcionando', async () => {
    createOrResumeSignupAccountMock.mockResolvedValue({ userId: 'user-1' })
    issuePasswordVerificationCodeMock.mockResolvedValue('123456')
    sendPasswordVerificationCodeEmailMock.mockResolvedValue({ ok: true })

    const result = await requestSignupVerificationCodeAction(
      {},
      makeFormData({ email: 'nuevo@example.com', password: 'Contrasena123' })
    )

    expect(result).toEqual({ success: 'Código enviado' })
    expect(createOrResumeSignupAccountMock).toHaveBeenCalledWith('nuevo@example.com', 'Contrasena123')
  })

  it('Caso B: bloqueado por el límite de IP', async () => {
    withIpRateLimitMock.mockResolvedValue({ allowed: false, retryAfterSeconds: 300 })

    const result = await requestSignupVerificationCodeAction(
      {},
      makeFormData({ email: 'nuevo@example.com', password: 'Contrasena123' })
    )

    expect(result.error).toBe(RATE_LIMITED_MESSAGE)
  })

  it('Caso C: al bloquear por rate limit, no se llega a crear la cuenta', async () => {
    withIpRateLimitMock.mockResolvedValue({ allowed: false, retryAfterSeconds: 300 })

    await requestSignupVerificationCodeAction({}, makeFormData({ email: 'nuevo@example.com', password: 'Contrasena123' }))

    expect(createOrResumeSignupAccountMock).not.toHaveBeenCalled()
    expect(issuePasswordVerificationCodeMock).not.toHaveBeenCalled()
  })

  it('Caso D: fail closed — si el rate limit reporta no permitido (p.ej. por RPC caída con failOpen:false), se bloquea sin crear cuenta', async () => {
    // Simula el resultado que produciría checkRateLimit/withIpRateLimit con
    // failOpen:false cuando la RPC rate_limit_hit falla — desde este call
    // site, el contrato observable es el mismo: allowed=false.
    checkRateLimitMock.mockResolvedValue({ allowed: false, retryAfterSeconds: 0 })

    const result = await requestSignupVerificationCodeAction(
      {},
      makeFormData({ email: 'nuevo@example.com', password: 'Contrasena123' })
    )

    expect(result.error).toBe(RATE_LIMITED_MESSAGE)
    expect(createOrResumeSignupAccountMock).not.toHaveBeenCalled()
  })

  it('pasa failOpen:false a withIpRateLimit y a checkRateLimit (endpoint de creación de cuentas)', async () => {
    createOrResumeSignupAccountMock.mockResolvedValue({ userId: 'user-1' })
    issuePasswordVerificationCodeMock.mockResolvedValue('123456')
    sendPasswordVerificationCodeEmailMock.mockResolvedValue({ ok: true })

    await requestSignupVerificationCodeAction({}, makeFormData({ email: 'nuevo@example.com', password: 'Contrasena123' }))

    expect(withIpRateLimitMock).toHaveBeenCalledWith('signup', 10, 600, { failOpen: false })
    expect(checkRateLimitMock).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'signup-email:nuevo@example.com', failOpen: false })
    )
  })

  it('Caso E: variaciones de mayúsculas/espacios del mismo email usan la misma clave de rate limit', async () => {
    createOrResumeSignupAccountMock.mockResolvedValue({ userId: 'user-1' })
    issuePasswordVerificationCodeMock.mockResolvedValue('123456')
    sendPasswordVerificationCodeEmailMock.mockResolvedValue({ ok: true })

    await requestSignupVerificationCodeAction({}, makeFormData({ email: 'User@Example.com', password: 'Contrasena123' }))
    await requestSignupVerificationCodeAction({}, makeFormData({ email: ' user@example.com ', password: 'Contrasena123' }))
    await requestSignupVerificationCodeAction({}, makeFormData({ email: 'USER@EXAMPLE.COM', password: 'Contrasena123' }))

    const emailRateLimitKeys = checkRateLimitMock.mock.calls.map((call) => (call[0] as { key: string }).key)
    expect(new Set(emailRateLimitKeys).size).toBe(1)
    expect(emailRateLimitKeys[0]).toBe('signup-email:user@example.com')
  })

  it('Caso F: emails legítimos distintos no comparten la clave de rate limit por email', async () => {
    createOrResumeSignupAccountMock.mockResolvedValue({ userId: 'user-1' })
    issuePasswordVerificationCodeMock.mockResolvedValue('123456')
    sendPasswordVerificationCodeEmailMock.mockResolvedValue({ ok: true })

    await requestSignupVerificationCodeAction({}, makeFormData({ email: 'ana@example.com', password: 'Contrasena123' }))
    await requestSignupVerificationCodeAction({}, makeFormData({ email: 'beto@example.com', password: 'Contrasena123' }))

    const emailRateLimitKeys = checkRateLimitMock.mock.calls.map((call) => (call[0] as { key: string }).key)
    expect(emailRateLimitKeys).toEqual(['signup-email:ana@example.com', 'signup-email:beto@example.com'])
    // Nota (riesgo pendiente, documentado en el informe): el límite por IP
    // SÍ es compartido entre usuarios legítimos distintos detrás de la
    // misma IP/NAT — eso es una limitación conocida de cualquier rate limit
    // por IP, no un bug de esta implementación.
  })
})

describe('requestSignupVerificationCodeAction — anti-enumeración (SEC-08)', () => {
  it('cuenta ya registrada y confirmada responde con el mismo éxito genérico que un signup nuevo', async () => {
    createOrResumeSignupAccountMock.mockResolvedValue(null)

    const result = await requestSignupVerificationCodeAction(
      {},
      makeFormData({ email: 'ya-registrado@example.com', password: 'Contrasena123' })
    )

    expect(result).toEqual({ success: 'Código enviado' })
    expect(issuePasswordVerificationCodeMock).not.toHaveBeenCalled()
    expect(sendPasswordVerificationCodeEmailMock).not.toHaveBeenCalled()
  })

  it('email nuevo y email ya registrado son indistinguibles en la respuesta', async () => {
    createOrResumeSignupAccountMock.mockResolvedValueOnce({ userId: 'user-1' })
    issuePasswordVerificationCodeMock.mockResolvedValue('123456')
    sendPasswordVerificationCodeEmailMock.mockResolvedValue({ ok: true })
    const newAccountResult = await requestSignupVerificationCodeAction(
      {},
      makeFormData({ email: 'nuevo@example.com', password: 'Contrasena123' })
    )

    createOrResumeSignupAccountMock.mockResolvedValueOnce(null)
    const alreadyRegisteredResult = await requestSignupVerificationCodeAction(
      {},
      makeFormData({ email: 'ya-registrado@example.com', password: 'Contrasena123' })
    )

    expect(newAccountResult).toEqual(alreadyRegisteredResult)
  })

  it('cooldown activo (código ya vigente) no revela el mensaje interno de cooldown', async () => {
    createOrResumeSignupAccountMock.mockResolvedValue({ userId: 'user-1' })
    issuePasswordVerificationCodeMock.mockRejectedValue(
      new AppError('Espera 42 segundos antes de solicitar un nuevo código.', 'COOLDOWN_ACTIVE')
    )

    const result = await requestSignupVerificationCodeAction(
      {},
      makeFormData({ email: 'existe-sin-confirmar@example.com', password: 'Contrasena123' })
    )

    expect(result).toEqual({ success: 'Código enviado' })
  })

  it('la respuesta nunca contiene el texto "ya está registrado"', async () => {
    createOrResumeSignupAccountMock.mockResolvedValue(null)

    const result = await requestSignupVerificationCodeAction(
      {},
      makeFormData({ email: 'ya-registrado@example.com', password: 'Contrasena123' })
    )

    expect(JSON.stringify(result)).not.toMatch(/registrad/i)
  })
})

describe('verifySignupCodeAction — anti-enumeración (SEC-08)', () => {
  it('cuenta ya registrada y confirmada responde con el mismo mensaje que un email nuevo sin código emitido', async () => {
    createOrResumeSignupAccountMock.mockResolvedValue(null)

    const result = await verifySignupCodeAction(
      {},
      makeFormData({ email: 'ya-registrado@example.com', password: 'Contrasena123', code: '123456' })
    )

    expect(result.error).toBe('El código ha expirado. Solicita uno nuevo.')
    expect(verifyAndConsumePasswordCodeMock).not.toHaveBeenCalled()
  })

  it('email COMPLETAMENTE NUEVO llamado directo (sin pasar por el paso 1) produce el MISMO mensaje que "cuenta ya registrada" — cierra el oráculo residual de CODE_EXPIRED vs CODE_INVALID', async () => {
    // Simula createOrResumeSignupAccount creando la cuenta nueva al vuelo
    // (comportamiento real: type:'signup' crea si no existe) y
    // verifyAndConsumePasswordCode sin ningún código para verificar todavía.
    createOrResumeSignupAccountMock.mockResolvedValue({ userId: 'user-nuevo' })
    verifyAndConsumePasswordCodeMock.mockRejectedValue(
      new AppError('El código ha expirado. Solicita uno nuevo.', 'CODE_EXPIRED')
    )

    const result = await verifySignupCodeAction(
      {},
      makeFormData({ email: 'nunca-visto@example.com', password: 'Contrasena123', code: '000000' })
    )

    expect(result.error).toBe('El código ha expirado. Solicita uno nuevo.')
  })

  it('código inválido para una cuenta con signup en curso sigue devolviendo su propio mensaje (sin cambios de UX legítima)', async () => {
    createOrResumeSignupAccountMock.mockResolvedValue({ userId: 'user-1' })
    verifyAndConsumePasswordCodeMock.mockRejectedValue(new AppError('El código no es correcto.', 'CODE_INVALID'))

    const result = await verifySignupCodeAction(
      {},
      makeFormData({ email: 'nuevo@example.com', password: 'Contrasena123', code: '000000' })
    )

    expect(result.error).toBe('El código no es correcto.')
  })

  it('la respuesta nunca contiene el texto "ya está registrado"', async () => {
    createOrResumeSignupAccountMock.mockResolvedValue(null)

    const result = await verifySignupCodeAction(
      {},
      makeFormData({ email: 'ya-registrado@example.com', password: 'Contrasena123', code: '123456' })
    )

    expect(JSON.stringify(result)).not.toMatch(/registrad/i)
  })
})

describe('verifySignupCodeAction — mismo cupo compartido (SEC-05)', () => {
  it('bloqueado por el mismo límite si se llama directamente, sin pasar por requestSignupVerificationCodeAction', async () => {
    withIpRateLimitMock.mockResolvedValue({ allowed: false, retryAfterSeconds: 300 })

    const result = await verifySignupCodeAction(
      {},
      makeFormData({ email: 'atacante-objetivo@example.com', password: 'Contrasena123', code: '123456' })
    )

    expect(result.error).toBe(RATE_LIMITED_MESSAGE)
    expect(createOrResumeSignupAccountMock).not.toHaveBeenCalled()
  })

  it('verificación legítima sigue funcionando cuando el rate limit permite la solicitud', async () => {
    createOrResumeSignupAccountMock.mockResolvedValue({ userId: 'user-1' })
    verifyAndConsumePasswordCodeMock.mockResolvedValue({ newEmail: null })
    updateUserByIdMock.mockResolvedValue({ error: null })

    const result = await verifySignupCodeAction(
      {},
      makeFormData({ email: 'nuevo@example.com', password: 'Contrasena123', code: '123456' })
    )

    expect(result).toEqual({ success: 'Registro completado' })
  })

  it('usa la MISMA clave de bucket ("signup"/"signup-email:") que requestSignupVerificationCodeAction', async () => {
    createOrResumeSignupAccountMock.mockResolvedValue({ userId: 'user-1' })
    verifyAndConsumePasswordCodeMock.mockResolvedValue({ newEmail: null })
    updateUserByIdMock.mockResolvedValue({ error: null })

    await verifySignupCodeAction({}, makeFormData({ email: 'nuevo@example.com', password: 'Contrasena123', code: '123456' }))

    expect(withIpRateLimitMock).toHaveBeenCalledWith('signup', 10, 600, { failOpen: false })
    expect(checkRateLimitMock).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'signup-email:nuevo@example.com', failOpen: false })
    )
  })
})
