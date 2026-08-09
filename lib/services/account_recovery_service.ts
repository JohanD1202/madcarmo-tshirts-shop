import { createAdminClient } from '@/lib/supabase/admin'
import { AppError } from '@/lib/errors/app_error'

// Server-only: resuelve un email a la cuenta real de Supabase Auth para el
// flujo "Olvidé mi Contraseña" (/recuperar-contrasena), sin exponer nunca
// datos de auth.users al cliente ni depender de un id que el navegador
// pueda manipular.
//
// admin.generateLink({ type: 'recovery', email }) es la pieza clave: a
// diferencia de 'magiclink' o 'signup', el tipo 'recovery' EXIGE que la
// cuenta ya exista (nunca crea una cuenta nueva) y, crucial, NO envía
// ningún correo por sí solo — solo genera el token server-side (enviar el
// correo es responsabilidad de quien llama, ver
// supabase.com/docs/reference/javascript/auth-admin-generatelink). Eso da,
// en una sola llamada de Admin API:
//   1. Confirmación de que el correo pertenece a una cuenta real, sin
//      exponer nada de esa cuenta al cliente (el resultado solo se usa acá,
//      server-side).
//   2. `user.id` — el mismo UUID que profiles.id en todo el proyecto (ver
//      requireUser/requireAdmin: `.eq('id', user.id)`), usado como
//      profile_id para el código de 6 dígitos.
//   3. `hashed_token` — token de un solo uso, verificable después con
//      supabase.auth.verifyOtp({ type: 'recovery', token_hash }) desde el
//      cliente de SESIÓN (lib/supabase/server.ts) para crear una sesión
//      real — nunca desde este cliente admin.
export type RecoveryAccount = { userId: string; hashedToken: string }

export async function findAuthUserForRecovery(email: string): Promise<RecoveryAccount | null> {
  const admin = createAdminClient()
  const { data, error } = await admin.auth.admin.generateLink({ type: 'recovery', email })

  if (error) {
    // Único caso donde "no existe cuenta" es una respuesta esperada, no un
    // fallo del sistema — cualquier otro error (rate limit, config, red) se
    // relanza como AppError genérico y NUNCA se interpreta como "correo no
    // registrado" (evita decirle a un usuario real que su cuenta no existe
    // por un problema transitorio).
    if (error.message.toLowerCase().includes('not found') || error.status === 404) {
      return null
    }
    throw new AppError('No se pudo verificar el correo. Intenta nuevamente en unos minutos.', error.code ?? 'RECOVERY_LOOKUP_FAILED')
  }

  if (!data.user || !data.properties?.hashed_token) {
    throw new AppError('No se pudo verificar el correo. Intenta nuevamente en unos minutos.', 'RECOVERY_LOOKUP_FAILED')
  }

  return { userId: data.user.id, hashedToken: data.properties.hashed_token }
}
