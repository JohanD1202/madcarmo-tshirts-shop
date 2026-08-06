import { createClient } from '@/lib/supabase/server'
import { AppError } from '@/lib/errors/app_error'

// Mismo motivo que requireAdmin (ver require_admin.ts): las Server Actions
// de Mi Cuenta son alcanzables por POST directo, así que cada una repite
// esta verificación en vez de confiar solo en el redirect de proxy.ts.
export async function requireUser() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    throw new AppError('No autenticado', 'UNAUTHENTICATED', 401)
  }

  return user
}
