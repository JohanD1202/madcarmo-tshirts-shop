'use server'

import { createClient } from '@/lib/supabase/server'
import { AppError } from '@/lib/errors/app_error'
import { type ActionState, errorMessage } from './action_state'
import { findAuthUserForRecovery } from '@/lib/services/account_recovery_service'
import { issuePasswordVerificationCode, verifyAndConsumePasswordCode } from '@/lib/services/account_verification_service'
import { sendPasswordVerificationCodeEmail } from '@/lib/email/account_email_service'

const EMAIL_REGEX = /\S+@\S+\.\S+/
const CODE_REGEX = /^\d{6}$/
const ACCOUNT_NOT_REGISTERED_ERROR = 'Este correo aún no está registrado.'

// Sirve tanto para "Enviar Código" como para "Reenviar Código" en
// /recuperar-contrasena (mismo patrón que
// requestPasswordVerificationCodeAction en account_auth_actions.ts, pero
// sin sesión previa: el email viene del formulario, no de requireUser()).
// No revela si el correo existe salvo por el mensaje explícitamente
// pedido — findAuthUserForRecovery nunca expone user_id/datos de
// auth.users al resultado de esta action.
export async function requestAccountRecoveryCodeAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const email = (formData.get('email') as string | null)?.trim() ?? ''
    if (!email) return { error: 'Ingresa tu correo electrónico.' }
    if (!EMAIL_REGEX.test(email)) return { error: 'El correo electrónico no es válido.' }

    const account = await findAuthUserForRecovery(email)
    if (!account) return { error: ACCOUNT_NOT_REGISTERED_ERROR }

    const code = await issuePasswordVerificationCode(account.userId, 'account_recovery')

    const result = await sendPasswordVerificationCodeEmail(email, code)
    if (!result.ok) {
      console.error(`Error enviando código de recuperación a ${email}:`, result.error)
      return { error: 'No pudimos enviar el código. Intenta nuevamente en unos minutos.' }
    }

    return { success: 'Código enviado' }
  } catch (err) {
    return { error: errorMessage(err, 'No pudimos enviar el código. Intenta nuevamente en unos minutos.') }
  }
}

// Verifica el código (server-side, nunca confía en el cliente) y, si es
// válido, crea una sesión REAL de Supabase Auth para esa cuenta exacta.
export async function verifyAccountRecoveryCodeAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const email = (formData.get('email') as string | null)?.trim() ?? ''
    const code = (formData.get('code') as string | null)?.trim() ?? ''

    if (!email) return { error: 'Ingresa tu correo electrónico.' }
    if (!code) return { error: 'Ingresa el código de 6 dígitos.' }
    if (!CODE_REGEX.test(code)) return { error: 'El código debe tener 6 dígitos.' }

    // Se resuelve de nuevo aquí, en este request — nunca se confía en un
    // userId que hubiera viajado desde el paso anterior por el cliente.
    // hashedToken también sale de esta llamada, fresco, para la creación
    // de sesión más abajo.
    const account = await findAuthUserForRecovery(email)
    if (!account) return { error: ACCOUNT_NOT_REGISTERED_ERROR }

    try {
      await verifyAndConsumePasswordCode(account.userId, code, 'account_recovery')
    } catch (err) {
      if (err instanceof AppError && err.code === 'CODE_INVALID') {
        return { error: 'El código ingresado no es correcto. Verifica los 6 dígitos e inténtalo nuevamente.' }
      }
      if (err instanceof AppError && err.code === 'CODE_EXPIRED') {
        return { error: 'Tu código expiró. Solicita uno nuevo para continuar.' }
      }
      throw err
    }

    // Cliente atado a las cookies de ESTA request (lib/supabase/server.ts),
    // nunca el admin client: verifyOtp con token_hash crea una sesión real
    // para exactamente la cuenta de account.userId (el token fue generado
    // por Supabase para ese user.id específico, no algo que el cliente
    // pueda elegir) y persiste la sesión vía el adaptador de cookies —
    // mismo mecanismo que ya usa updateUser() en account_auth_actions.ts.
    // Nunca se guarda ningún id en localStorage ni se "loguea" desde el
    // frontend.
    const supabase = await createClient()
    const { error } = await supabase.auth.verifyOtp({ type: 'recovery', token_hash: account.hashedToken })
    if (error) throw new AppError('No se pudo iniciar tu sesión. Intenta nuevamente.', error.code ?? 'SESSION_CREATION_FAILED')

    return { success: 'Acceso recuperado' }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al verificar el código') }
  }
}
