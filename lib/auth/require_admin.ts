import { createClient } from '@/lib/supabase/server'
import { AppError } from '@/lib/errors/app_error'

// Server Functions son alcanzables por POST directo sin pasar por proxy.ts,
// así que cada mutación de admin debe repetir esta verificación en vez de
// confiar únicamente en el redirect de proxy.ts.
export async function requireAdmin() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    throw new AppError('No autenticado', 'UNAUTHENTICATED', 401)
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single()

  if (profile?.role !== 'admin') {
    throw new AppError('No autorizado', 'FORBIDDEN', 403)
  }

  return user
}
