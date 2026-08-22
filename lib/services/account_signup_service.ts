import { createAdminClient } from '@/lib/supabase/admin'
import { AppError } from '@/lib/errors/app_error'

// Server-only: crea (o retoma) la cuenta de Supabase Auth pendiente de
// verificar para el flujo de Registro con código de 6 dígitos (ver
// app/registro/page.tsx / lib/actions/account_signup_actions.ts). Mismo
// patrón que findAuthUserForRecovery (account_recovery_service.ts), pero
// con type: 'signup' en vez de 'recovery'.
//
// admin.generateLink({ type: 'signup', email, password }) es la pieza
// clave: a diferencia de 'recovery' (exige que la cuenta ya exista), este
// tipo CREA la cuenta si no existe, o la retoma si ya existe pero sigue sin
// confirmar (ej. un intento de registro anterior que se abandonó antes de
// introducir el código) — y, crucial, NO envía ningún correo por sí solo
// (enviar el código de 6 dígitos por nuestro propio proveedor es
// responsabilidad de quien llama, mismo motivo que documenta
// account_recovery_service.ts). Si el correo ya pertenece a una cuenta
// CONFIRMADA, generateLink devuelve error ("already registered"/
// email_exists) — ahí se devuelve null, nunca se crea ni se toca esa
// cuenta.
//
// El trigger handle_new_user (ver
// 20260726160000_remove_customer_table_phase2.sql) crea la fila de
// profiles automáticamente al crearse (o reusarse) el auth.users, así que
// el profile_id queda disponible de inmediato para emitir el código de
// verificación (ver issuePasswordVerificationCode).
export type SignupAccount = { userId: string }

export async function createOrResumeSignupAccount(email: string, password: string): Promise<SignupAccount | null> {
  const admin = createAdminClient()
  const { data, error } = await admin.auth.admin.generateLink({ type: 'signup', email, password })

  if (error) {
    const message = error.message.toLowerCase()
    if (error.code === 'email_exists' || message.includes('already registered') || message.includes('already exists')) {
      return null
    }
    throw new AppError('No se pudo iniciar el registro. Intenta nuevamente en unos minutos.', error.code ?? 'SIGNUP_LOOKUP_FAILED')
  }

  if (!data.user) {
    throw new AppError('No se pudo iniciar el registro. Intenta nuevamente en unos minutos.', 'SIGNUP_LOOKUP_FAILED')
  }

  // Fuerza la contraseña a la del intento actual — por si esta cuenta ya
  // existía sin confirmar de un intento de registro anterior con OTRA
  // contraseña, generateLink no garantiza actualizarla por sí solo.
  const { error: passwordError } = await admin.auth.admin.updateUserById(data.user.id, { password })
  if (passwordError) {
    throw new AppError('No se pudo iniciar el registro. Intenta nuevamente en unos minutos.', passwordError.code ?? 'SIGNUP_PASSWORD_FAILED')
  }

  return { userId: data.user.id }
}
