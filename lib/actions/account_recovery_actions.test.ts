import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '@/lib/errors/app_error'

// SEC-03 (auditoría de seguridad): estos tests cubren específicamente
// anti-enumeración (la respuesta debe ser idéntica exista o no la cuenta) y
// rate limiting (por IP y por email, sin evadirse con mayúsculas/espacios) en
// el flujo de "Olvidé mi contraseña". No cubren el resto del archivo más
// allá de lo tocado por SEC-03.

const {
  findAuthUserForRecoveryMock,
  issuePasswordVerificationCodeMock,
  verifyAndConsumePasswordCodeMock,
  sendPasswordVerificationCodeEmailMock,
  withIpRateLimitMock,
  checkRateLimitMock,
  createClientMock,
} = vi.hoisted(() => {
  // Ninguno de los tests de este archivo llega a verifyOtp (todos los casos
  // de verifyAccountRecoveryCodeAction cubiertos acá cortan antes, por
  // cuenta inexistente o código inválido) — no se destructura fuera de este
  // closure para no dejar un mock sin usar.
  const verifyOtpMock = vi.fn()
  return {
    findAuthUserForRecoveryMock: vi.fn(),
    issuePasswordVerificationCodeMock: vi.fn(),
    verifyAndConsumePasswordCodeMock: vi.fn(),
    sendPasswordVerificationCodeEmailMock: vi.fn(),
    withIpRateLimitMock: vi.fn(),
    checkRateLimitMock: vi.fn(),
    createClientMock: vi.fn(async () => ({ auth: { verifyOtp: verifyOtpMock } })),
  }
})

vi.mock('@/lib/services/account_recovery_service', () => ({
  findAuthUserForRecovery: findAuthUserForRecoveryMock,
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
vi.mock('@/lib/supabase/server', () => ({ createClient: createClientMock }))

const { requestAccountRecoveryCodeAction, verifyAccountRecoveryCodeAction } = await import('./account_recovery_actions')

const CODE_INVALID_ERROR = 'El código ingresado no es correcto. Verifica los 6 dígitos e inténtalo nuevamente.'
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

describe('requestAccountRecoveryCodeAction — anti-enumeración', () => {
  it('Caso A: cuenta existente responde con el éxito genérico', async () => {
    findAuthUserForRecoveryMock.mockResolvedValue({ userId: 'user-1', hashedToken: 'hash-1' })
    issuePasswordVerificationCodeMock.mockResolvedValue('123456')
    sendPasswordVerificationCodeEmailMock.mockResolvedValue({ ok: true })

    const result = await requestAccountRecoveryCodeAction({}, makeFormData({ email: 'existe@example.com' }))

    expect(result).toEqual({ success: 'Código enviado' })
  })

  it('Caso B: cuenta inexistente responde EXACTAMENTE igual, sin llegar a emitir código ni correo', async () => {
    findAuthUserForRecoveryMock.mockResolvedValue(null)

    const result = await requestAccountRecoveryCodeAction({}, makeFormData({ email: 'noexiste@example.com' }))

    expect(result).toEqual({ success: 'Código enviado' })
    expect(issuePasswordVerificationCodeMock).not.toHaveBeenCalled()
    expect(sendPasswordVerificationCodeEmailMock).not.toHaveBeenCalled()
  })

  it('A y B son indistinguibles: misma forma de respuesta exista o no la cuenta', async () => {
    findAuthUserForRecoveryMock.mockResolvedValueOnce({ userId: 'user-1', hashedToken: 'hash-1' })
    issuePasswordVerificationCodeMock.mockResolvedValue('123456')
    sendPasswordVerificationCodeEmailMock.mockResolvedValue({ ok: true })
    const existingAccountResult = await requestAccountRecoveryCodeAction({}, makeFormData({ email: 'existe@example.com' }))

    findAuthUserForRecoveryMock.mockResolvedValueOnce(null)
    const nonExistingAccountResult = await requestAccountRecoveryCodeAction({}, makeFormData({ email: 'noexiste@example.com' }))

    expect(existingAccountResult).toEqual(nonExistingAccountResult)
  })

  it('cooldown activo (código ya vigente) no revela el mensaje interno de cooldown', async () => {
    findAuthUserForRecoveryMock.mockResolvedValue({ userId: 'user-1', hashedToken: 'hash-1' })
    issuePasswordVerificationCodeMock.mockRejectedValue(
      new AppError('Espera 42 segundos antes de solicitar un nuevo código.', 'COOLDOWN_ACTIVE')
    )

    const result = await requestAccountRecoveryCodeAction({}, makeFormData({ email: 'existe@example.com' }))

    expect(result).toEqual({ success: 'Código enviado' })
  })

  it('Caso F: un error inesperado de Supabase devuelve un mensaje genérico que no menciona el estado de la cuenta', async () => {
    findAuthUserForRecoveryMock.mockRejectedValue(
      new AppError('No se pudo verificar el correo. Intenta nuevamente en unos minutos.', 'RECOVERY_LOOKUP_FAILED')
    )

    const result = await requestAccountRecoveryCodeAction({}, makeFormData({ email: 'x@example.com' }))

    expect(result.error).toBe('No se pudo verificar el correo. Intenta nuevamente en unos minutos.')
    expect(result.error).not.toMatch(/registrad/i)
  })
})

describe('requestAccountRecoveryCodeAction — rate limiting', () => {
  it('Caso C: bloqueado por el límite de IP antes de consultar si la cuenta existe', async () => {
    withIpRateLimitMock.mockResolvedValue({ allowed: false, retryAfterSeconds: 300 })

    const result = await requestAccountRecoveryCodeAction({}, makeFormData({ email: 'x@example.com' }))

    expect(result.error).toBe(RATE_LIMITED_MESSAGE)
    expect(findAuthUserForRecoveryMock).not.toHaveBeenCalled()
    expect(withIpRateLimitMock).toHaveBeenCalledWith('account-recovery-request', 5, 600, { failOpen: false })
  })

  it('Caso D: bloqueado por el límite de email antes de consultar si la cuenta existe', async () => {
    checkRateLimitMock.mockResolvedValue({ allowed: false, retryAfterSeconds: 300 })

    const result = await requestAccountRecoveryCodeAction({}, makeFormData({ email: 'x@example.com' }))

    expect(result.error).toBe(RATE_LIMITED_MESSAGE)
    expect(findAuthUserForRecoveryMock).not.toHaveBeenCalled()
  })

  it('Caso E: variaciones de mayúsculas/espacios del mismo email usan la misma clave de rate limit', async () => {
    findAuthUserForRecoveryMock.mockResolvedValue(null)

    await requestAccountRecoveryCodeAction({}, makeFormData({ email: 'User@Example.com' }))
    await requestAccountRecoveryCodeAction({}, makeFormData({ email: ' user@example.com ' }))
    await requestAccountRecoveryCodeAction({}, makeFormData({ email: 'USER@EXAMPLE.COM' }))

    const emailRateLimitKeys = checkRateLimitMock.mock.calls.map((call) => (call[0] as { key: string }).key)
    expect(new Set(emailRateLimitKeys).size).toBe(1)
    expect(emailRateLimitKeys[0]).toBe('account-recovery-request-email:user@example.com')
  })
})

describe('verifyAccountRecoveryCodeAction — anti-enumeración', () => {
  it('cuenta inexistente responde con el mismo mensaje que un código inválido', async () => {
    findAuthUserForRecoveryMock.mockResolvedValue(null)

    const result = await verifyAccountRecoveryCodeAction({}, makeFormData({ email: 'noexiste@example.com', code: '123456' }))

    expect(result.error).toBe(CODE_INVALID_ERROR)
  })

  it('código inválido para una cuenta existente responde con el mismo mensaje', async () => {
    findAuthUserForRecoveryMock.mockResolvedValue({ userId: 'user-1', hashedToken: 'hash-1' })
    verifyAndConsumePasswordCodeMock.mockRejectedValue(new AppError('El código no es correcto.', 'CODE_INVALID'))

    const result = await verifyAccountRecoveryCodeAction({}, makeFormData({ email: 'existe@example.com', code: '000000' }))

    expect(result.error).toBe(CODE_INVALID_ERROR)
  })
})
