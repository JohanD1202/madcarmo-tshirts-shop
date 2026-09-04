import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ValidateDiscountCodeResult } from '@/types/database'

// applyDiscountCodeAction atiende el botón "APLICAR" del checkout — nunca
// redime ni reserva nada (ver validate_discount_code, de solo lectura).
// Estos tests cubren la traducción del resultado de la RPC a los estados
// que la UI necesita mostrar (vacío, formato inválido/inexistente, ya
// redimido, válido, error inesperado — requisito 6/18) sin volver a
// probar la lógica de elegibilidad en sí (eso vive en Postgres, ver
// evaluate_discount_code).
const { validateDiscountCodeMock, withIpRateLimitMock, checkRateLimitMock } = vi.hoisted(() => ({
  validateDiscountCodeMock: vi.fn(),
  withIpRateLimitMock: vi.fn(),
  checkRateLimitMock: vi.fn(),
}))

vi.mock('@/lib/services/discount_code_service', () => ({ validateDiscountCode: validateDiscountCodeMock }))
vi.mock('@/lib/security/rate_limit', () => ({
  withIpRateLimit: withIpRateLimitMock,
  checkRateLimit: checkRateLimitMock,
  RATE_LIMITED_MESSAGE: 'Demasiados intentos en poco tiempo. Espera unos minutos e inténtalo de nuevo.',
}))

const { applyDiscountCodeAction } = await import('./discount_code_actions')

function makeResult(overrides: Partial<ValidateDiscountCodeResult> = {}): ValidateDiscountCodeResult {
  return { is_valid: false, reason: 'not_found', code: null, discount_type: null, discount_value: null, ...overrides }
}

describe('applyDiscountCodeAction', () => {
  beforeEach(() => {
    withIpRateLimitMock.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 })
    checkRateLimitMock.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 })
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('rate limit superado (Fase 2 · H3) -> "invalid/not_found" sin llamar a la RPC', async () => {
    withIpRateLimitMock.mockResolvedValue({ allowed: false, retryAfterSeconds: 300 })

    const result = await applyDiscountCodeAction('MADCARMO10', 'ana@example.com')

    expect(result).toEqual({ status: 'invalid', reason: 'not_found' })
    expect(validateDiscountCodeMock).not.toHaveBeenCalled()
  })

  it('MADCARMO10 válido -> status "valid" con el % real devuelto por la RPC', async () => {
    validateDiscountCodeMock.mockResolvedValue(
      makeResult({ is_valid: true, reason: 'ok', code: 'MADCARMO10', discount_type: 'percentage', discount_value: 10 })
    )

    const result = await applyDiscountCodeAction('MADCARMO10', 'ana@example.com')

    expect(result).toEqual({ status: 'valid', code: 'MADCARMO10', discountType: 'percentage', discountValue: 10 })
    expect(validateDiscountCodeMock).toHaveBeenCalledWith('MADCARMO10', 'ana@example.com')
  })

  it('código inexistente -> status "invalid", reason "not_found"', async () => {
    validateDiscountCodeMock.mockResolvedValue(makeResult({ reason: 'not_found' }))

    const result = await applyDiscountCodeAction('NOEXISTE', 'ana@example.com')

    expect(result).toEqual({ status: 'invalid', reason: 'not_found' })
  })

  it('código vacío -> status "invalid", reason "empty"', async () => {
    validateDiscountCodeMock.mockResolvedValue(makeResult({ reason: 'empty' }))

    const result = await applyDiscountCodeAction('', 'ana@example.com')

    expect(result).toEqual({ status: 'invalid', reason: 'empty' })
  })

  it('código ya redimido por este correo -> status "invalid", reason "already_redeemed"', async () => {
    validateDiscountCodeMock.mockResolvedValue(
      makeResult({ reason: 'already_redeemed', code: 'MADCARMO10', discount_type: 'percentage', discount_value: 10 })
    )

    const result = await applyDiscountCodeAction('MADCARMO10', 'ana@example.com')

    expect(result).toEqual({ status: 'invalid', reason: 'already_redeemed' })
  })

  it('correo inválido/vacío -> status "invalid", reason "invalid_email"', async () => {
    validateDiscountCodeMock.mockResolvedValue(makeResult({ reason: 'invalid_email' }))

    const result = await applyDiscountCodeAction('MADCARMO10', '')

    expect(result).toEqual({ status: 'invalid', reason: 'invalid_email' })
  })

  it('la RPC falla (error de red/Postgres) -> status "error", nunca lanza hacia el componente', async () => {
    validateDiscountCodeMock.mockRejectedValue(new Error('boom'))

    const result = await applyDiscountCodeAction('MADCARMO10', 'ana@example.com')

    expect(result).toEqual({ status: 'error' })
  })

  it('código en minúsculas se envía tal cual llega (la normalización a mayúsculas es responsabilidad del input, no de esta acción)', async () => {
    validateDiscountCodeMock.mockResolvedValue(
      makeResult({ is_valid: true, reason: 'ok', code: 'MADCARMO10', discount_type: 'percentage', discount_value: 10 })
    )

    await applyDiscountCodeAction('madcarmo10', 'ana@example.com')

    expect(validateDiscountCodeMock).toHaveBeenCalledWith('madcarmo10', 'ana@example.com')
  })
})
