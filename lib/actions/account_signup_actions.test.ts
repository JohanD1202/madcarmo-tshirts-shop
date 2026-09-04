import { beforeEach, describe, expect, it, vi } from 'vitest'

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
