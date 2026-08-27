import { createClient } from '@/lib/supabase/server'
import { handleError } from '@/lib/errors/app_error'
import type { ValidateDiscountCodeResult } from '@/types/database'

// validate_discount_code (ver supabase/migrations/20260918000000_discount_codes.sql)
// está otorgada a anon/authenticated — el cliente de sesión normal alcanza,
// igual que newsletter_settings_service.ts. Es de solo lectura: nunca
// redime ni reserva nada, así que puede llamarse tantas veces como el
// comprador pulse "APLICAR" sin ningún efecto secundario.
export async function validateDiscountCode(code: string, email: string): Promise<ValidateDiscountCodeResult> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('validate_discount_code', { p_code: code, p_email: email }).single()

  handleError(error)

  return data as ValidateDiscountCodeResult
}
