'use server'

import { AppError } from '@/lib/errors/app_error'
import { type ActionState, errorMessage } from './action_state'
import { createOrResumeSignupAccount } from '@/lib/services/account_signup_service'
import { issuePasswordVerificationCode, verifyAndConsumePasswordCode } from '@/lib/services/account_verification_service'
import { sendPasswordVerificationCodeEmail } from '@/lib/email/account_email_service'
import { validateEmail } from '@/lib/auth/auth_form_validation'
import { validateNewPasswordNoConfirm } from '@/lib/auth/password_rules'
import { ALREADY_REGISTERED_ERROR } from '@/lib/auth/verification_code_messages'
import { createAdminClient } from '@/lib/supabase/admin'
import { checkRateLimit, withIpRateLimit, RATE_LIMITED_MESSAGE } from '@/lib/security/rate_limit'

const CODE_REGEX = /^\d{6}$/
const SIGNUP_INTRO_TEXT = 'Usa este código para verificar tu correo y completar tu registro en Madcarmo.'

// SEC-05 (auditoría de seguridad): límite por IP + por email, COMPARTIDO
// entre requestSignupVerificationCodeAction y verifySignupCodeAction — las
// dos llaman a createOrResumeSignupAccount, que es lo que en este proyecto
// hace las veces de `supabase.auth.signUp` (admin.generateLink({type:
// 'signup', ...}) CREA la cuenta de Auth desde el primer llamado con un
// email nuevo, exista o no después un código válido). Si el límite solo
// cubriera el primer paso, bastaría con llamar verifySignupCodeAction
// directamente (email adivinado + código cualquiera) para seguir creando
// cuentas sin pasar por él. Mismo `name`/clave en ambos call sites = un
// único cupo compartido, no dos cupos independientes que sumen el doble.
//
// failOpen: false en los dos (a diferencia del resto de rate limits del
// proyecto) — es un endpoint de creación de cuentas; si la RPC de rate
// limiting falla, se prefiere bloquear a dejarlo sin protección (mismo
// criterio ya aplicado en requestAccountRecoveryCodeAction, SEC-03).
//
// Valores: 10/10min por IP (misma magnitud que pqrsf-lookup, ya usada en
// este proyecto para un endpoint público que un usuario legítimo puede
// necesitar tocar varias veces seguidas — acá cubre "enviar código" +
// varios intentos de "verificar" de una sola sesión de registro real).
// 5/hora por email (misma magnitud que pqrsf-lookup por radicado) — limita
// el spam de correos de verificación contra un mismo destinatario aunque el
// atacante rote de IP.
async function checkSignupRateLimit(email: string): Promise<{ allowed: boolean }> {
  const emailKey = email.toLowerCase()
  const [ipRl, emailRl] = await Promise.all([
    withIpRateLimit('signup', 10, 600, { failOpen: false }),
    checkRateLimit({ key: `signup-email:${emailKey}`, max: 5, windowSeconds: 3600, failOpen: false }),
  ])
  return { allowed: ipRl.allowed && emailRl.allowed }
}

// Dispara tanto el envío inicial ("Enviar código") como "Reenviar Código"
// del paso 1 de Registro (ver app/registro/page.tsx) — mismo patrón que
// requestPasswordVerificationCodeAction (account_auth_actions.ts) y
// requestAccountRecoveryCodeAction (account_recovery_actions.ts), pero acá
// la cuenta todavía no existía: createOrResumeSignupAccount la crea (o
// retoma un intento anterior sin confirmar) antes de poder emitir el
// código, ver account_signup_service.ts.
export async function requestSignupVerificationCodeAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const email = (formData.get('email') as string | null)?.trim() ?? ''
    const password = (formData.get('password') as string | null) ?? ''

    const emailError = validateEmail(email)
    if (emailError) return { error: emailError }
    const passwordError = validateNewPasswordNoConfirm(password)
    if (passwordError) return { error: passwordError }

    const rl = await checkSignupRateLimit(email)
    if (!rl.allowed) return { error: RATE_LIMITED_MESSAGE }

    const account = await createOrResumeSignupAccount(email, password)
    if (!account) return { error: ALREADY_REGISTERED_ERROR }

    const code = await issuePasswordVerificationCode(account.userId, 'signup')

    const result = await sendPasswordVerificationCodeEmail(email, code, SIGNUP_INTRO_TEXT)
    if (!result.ok) {
      console.error(`Error enviando código de registro a ${email}:`, result.error)
      return { error: 'No pudimos enviar el código. Intenta nuevamente en unos minutos.' }
    }

    return { success: 'Código enviado' }
  } catch (err) {
    return { error: errorMessage(err, 'No pudimos enviar el código. Intenta nuevamente en unos minutos.') }
  }
}

// Verifica el código (server-side, nunca confía en el cliente) y, si es
// válido, confirma el correo de la cuenta pendiente creada en el paso
// anterior. No crea sesión ni devuelve tokens: a diferencia de
// verifyAccountRecoveryCodeAction (que sí necesita crear sesión porque no
// hay contraseña de por medio), acá el cliente ya tiene email+password en
// el propio formulario y simplemente llama supabase.auth.signInWithPassword
// justo después de recibir éxito — el mismo call que ya usa /login, sin
// agregar una segunda forma de iniciar sesión.
export async function verifySignupCodeAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const email = (formData.get('email') as string | null)?.trim() ?? ''
    const password = (formData.get('password') as string | null) ?? ''
    const code = (formData.get('code') as string | null)?.trim() ?? ''

    if (!email) return { error: 'Ingresa tu correo electrónico.' }
    if (!code) return { error: 'Ingresa el código de verificación.' }
    if (!CODE_REGEX.test(code)) return { error: 'El código debe tener 6 dígitos.' }

    // SEC-05: mismo cupo compartido con requestSignupVerificationCodeAction
    // (ver checkSignupRateLimit) — createOrResumeSignupAccount de la línea
    // de abajo puede crear la cuenta igual que en el paso anterior.
    const rl = await checkSignupRateLimit(email)
    if (!rl.allowed) return { error: RATE_LIMITED_MESSAGE }

    // Se resuelve de nuevo acá (idempotente: generateLink no envía correo,
    // ver account_signup_service.ts), nunca se confía en un userId que
    // hubiera viajado desde el paso anterior por el cliente.
    const account = await createOrResumeSignupAccount(email, password)
    if (!account) return { error: ALREADY_REGISTERED_ERROR }

    try {
      await verifyAndConsumePasswordCode(account.userId, code, 'signup')
    } catch (err) {
      if (err instanceof AppError && err.code === 'CODE_INVALID') {
        return { error: 'El código no es correcto.' }
      }
      if (err instanceof AppError && err.code === 'CODE_EXPIRED') {
        return { error: 'El código ha expirado. Solicita uno nuevo.' }
      }
      throw err
    }

    const admin = createAdminClient()
    const { error } = await admin.auth.admin.updateUserById(account.userId, { email_confirm: true })
    if (error) throw new AppError('No se pudo completar el registro. Intenta nuevamente.', error.code ?? 'SIGNUP_CONFIRM_FAILED')

    return { success: 'Registro completado' }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al verificar el código') }
  }
}
