'use server'

import { validateDiscountCode } from '@/lib/services/discount_code_service'
import { checkRateLimit, withIpRateLimit } from '@/lib/security/rate_limit'
import type { DiscountCodeInvalidReason } from '@/types/database'

export type ApplyDiscountCodeResult =
  | { status: 'valid'; code: string; discountType: 'percentage' | 'fixed_amount'; discountValue: number }
  | { status: 'invalid'; reason: DiscountCodeInvalidReason }
  | { status: 'error' }

// Atiende el botón "APLICAR" del checkout. Server Action de solo lectura
// (ver validate_discount_code): nunca reserva stock, nunca crea un
// payment_attempt, nunca redime nada — puede llamarse tantas veces como el
// comprador quiera sin consumir el cupón (requisito 8). La verificación
// AUTORITATIVA (la que de verdad decide cuánto se cobra) vuelve a correr
// dentro de prepare_wompi_payment al iniciar el pago — este resultado es
// solo una vista previa para la UI.
//
// `reason: 'ok'` de la RPC nunca debería llegar acá sin is_valid=true (ver
// evaluate_discount_code), pero se normaliza a 'not_found' como fallback
// defensivo para no filtrar un estado sin mensaje mapeado en la UI.
export async function applyDiscountCodeAction(code: string, email: string): Promise<ApplyDiscountCodeResult> {
  try {
    // SEGURIDAD (Fase 2 · H3): frena la fuerza bruta / enumeración de
    // códigos. Un comprador real pulsa "APLICAR" un puñado de veces; 15/10
    // min por IP + 30/h por email es holgado. failOpen (default): un fallo
    // transitorio del limiter no debe impedir aplicar un cupón válido.
    const emailKey = (email ?? '').trim().toLowerCase()
    const [ipRl, emailRl] = await Promise.all([
      withIpRateLimit('discount-apply', 15, 600),
      emailKey
        ? checkRateLimit({ key: `discount-apply-email:${emailKey}`, max: 30, windowSeconds: 3600 })
        : Promise.resolve({ allowed: true, retryAfterSeconds: 0 }),
    ])
    if (!ipRl.allowed || !emailRl.allowed) {
      return { status: 'invalid', reason: 'not_found' }
    }

    const result = await validateDiscountCode(code, email)

    if (!result.is_valid || !result.code || !result.discount_type || result.discount_value == null) {
      const reason = result.reason === 'ok' ? 'not_found' : result.reason
      return { status: 'invalid', reason }
    }

    return { status: 'valid', code: result.code, discountType: result.discount_type, discountValue: result.discount_value }
  } catch (err) {
    console.error('Error validando código de descuento', err)
    return { status: 'error' }
  }
}
