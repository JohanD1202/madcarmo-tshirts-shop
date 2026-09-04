'use server'

import { AppError } from '@/lib/errors/app_error'
import { type ActionState, errorMessage } from './action_state'
import { createOrResumeSignupAccount } from '@/lib/services/account_signup_service'
import { issuePasswordVerificationCode, verifyAndConsumePasswordCode } from '@/lib/services/account_verification_service'
import { sendPasswordVerificationCodeEmail } from '@/lib/email/account_email_service'
import { validateEmail } from '@/lib/auth/auth_form_validation'
import { validateNewPasswordNoConfirm } from '@/lib/auth/password_rules'
import { createAdminClient } from '@/lib/supabase/admin'
import { checkRateLimit, withIpRateLimit, RATE_LIMITED_MESSAGE } from '@/lib/security/rate_limit'

const CODE_REGEX = /^\d{6}$/
const SIGNUP_INTRO_TEXT = 'Usa este código para verificar tu correo y completar tu registro en Madcarmo.'
// SEC-08 (auditoría de seguridad): éxito genérico de "Enviar/Reenviar
// código" — se devuelve EXACTAMENTE igual si el correo es nuevo, si ya
// tenía un intento de registro sin confirmar (createOrResumeSignupAccount
// lo retoma), si ya pertenece a una cuenta CONFIRMADA (createOrResumeSignupAccount
// devuelve null en ese caso), o si ya había un código vigente (cooldown de
// 60s). Antes, el caso "cuenta ya confirmada" devolvía ALREADY_REGISTERED_ERROR
// — un oráculo público de enumeración de cuentas (SEC-08). Ese mensaje
// SIGUE existiendo en lib/auth/verification_code_messages.ts porque
// account_auth_actions.ts lo usa en "Cambiar Correo" — un flujo que exige
// sesión (requireUser()) antes de siquiera preguntar, así que no es
// enumeración pública; ese uso NO se toca.
const CODE_REQUEST_SUCCESS = 'Código enviado'
// SEC-08: mensaje para el caso "esta cuenta ya existe y está confirmada" en
// verifySignupCodeAction. Debe coincidir con el mensaje que produciría un
// email COMPLETAMENTE NUEVO llamado directamente sin pasar por el paso 1
// (createOrResumeSignupAccount lo crearía sin código emitido todavía ->
// verifyAndConsumePasswordCode no encuentra código -> 'CODE_EXPIRED', no
// 'CODE_INVALID'). Por eso se reutiliza el mismo texto de expiración, NO
// el de "código incorrecto" — ver comentario dentro de la función.
const CODE_EXPIRED_ERROR = 'El código ha expirado. Solicita uno nuevo.'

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
    // SEC-08: nunca revelar que el correo ya pertenece a una cuenta
    // confirmada — misma respuesta de éxito que si el código se hubiera
    // enviado de verdad.
    if (!account) return { success: CODE_REQUEST_SUCCESS }

    let code: string
    try {
      code = await issuePasswordVerificationCode(account.userId, 'signup')
    } catch (err) {
      // SEC-08: si ya había un código vigente (cooldown de 60s, ver
      // account_verification_service.ts), NO se distingue este caso del de
      // "código recién enviado" — devolver el mensaje específico de
      // cooldown acá permitiría enumerar cuentas enviando dos solicitudes
      // seguidas para el mismo correo (el caso "cuenta ya confirmada"
      // jamás produce este mensaje, porque nunca llega a esta línea).
      // Mismo criterio aplicado en requestAccountRecoveryCodeAction (SEC-03).
      if (err instanceof AppError && err.code === 'COOLDOWN_ACTIVE') {
        return { success: CODE_REQUEST_SUCCESS }
      }
      throw err
    }

    const result = await sendPasswordVerificationCodeEmail(email, code, SIGNUP_INTRO_TEXT)
    if (!result.ok) {
      console.error(`Error enviando código de registro a ${email}:`, result.error)
      return { error: 'No pudimos enviar el código. Intenta nuevamente en unos minutos.' }
    }

    return { success: CODE_REQUEST_SUCCESS }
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
    // SEC-08: el mensaje debe ser el mismo que produciría un email
    // COMPLETAMENTE NUEVO llamado directo a esta action (sin pasar por
    // requestSignupVerificationCodeAction): createOrResumeSignupAccount lo
    // crearía igual, sin ningún código emitido todavía, así que
    // verifyAndConsumePasswordCode caería en 'CODE_EXPIRED' más abajo — NO
    // en 'CODE_INVALID'. Devolver el mensaje de "código incorrecto" acá
    // (como se hizo en un primer intento) habría dejado un oráculo
    // residual: "código incorrecto" = cuenta ya registrada vs. "código
    // expirado" = cuenta nueva. Con el mismo mensaje en ambos casos, un
    // atacante que salte el paso 1 y adivine un email + código cualquiera
    // no puede distinguir "ya existe" de "no existe". Mismo criterio de
    // fondo que verifyAccountRecoveryCodeAction (SEC-03).
    if (!account) return { error: CODE_EXPIRED_ERROR }

    try {
      await verifyAndConsumePasswordCode(account.userId, code, 'signup')
    } catch (err) {
      if (err instanceof AppError && err.code === 'CODE_INVALID') {
        return { error: 'El código no es correcto.' }
      }
      if (err instanceof AppError && err.code === 'CODE_EXPIRED') {
        return { error: CODE_EXPIRED_ERROR }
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
