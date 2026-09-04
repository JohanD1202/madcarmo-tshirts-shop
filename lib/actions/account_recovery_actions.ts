'use server'

import { createClient } from '@/lib/supabase/server'
import { AppError } from '@/lib/errors/app_error'
import { type ActionState, errorMessage } from './action_state'
import { findAuthUserForRecovery } from '@/lib/services/account_recovery_service'
import { issuePasswordVerificationCode, verifyAndConsumePasswordCode } from '@/lib/services/account_verification_service'
import { sendPasswordVerificationCodeEmail } from '@/lib/email/account_email_service'
import { checkRateLimit, withIpRateLimit, RATE_LIMITED_MESSAGE } from '@/lib/security/rate_limit'

const EMAIL_REGEX = /\S+@\S+\.\S+/
const CODE_REGEX = /^\d{6}$/
// SEC-03 (auditoría de seguridad): un mismo mensaje para "código incorrecto"
// y "esta cuenta no existe". Antes existía un ACCOUNT_NOT_REGISTERED_ERROR
// distinto ("Este correo aún no está registrado.") que permitía enumerar
// cuentas registradas probando emails contra este formulario — ver
// verifyAccountRecoveryCodeAction más abajo, que es el único lugar donde
// hacía falta distinguir "no existe" de "código inválido" y ya no lo hace.
const CODE_INVALID_ERROR = 'El código ingresado no es correcto. Verifica los 6 dígitos e inténtalo nuevamente.'
// Éxito genérico de "Enviar/Reenviar código" — se devuelve EXACTAMENTE igual
// exista o no la cuenta, y también cuando ya había un código vigente
// (cooldown activo, ver más abajo). El wording no cambia respecto al que ya
// existía; solo se unifica el caso en el que se devuelve.
const CODE_REQUEST_SUCCESS = 'Código enviado'

// verifyOtp ya deja la sesión en las cookies de ESTA response (vía el
// adaptador de lib/supabase/server.ts), pero eso por sí solo no le avisa al
// GoTrueClient del NAVEGADOR (lib/supabase/client.ts, su propio estado en
// memoria) que ahora hay sesión — ese cliente solo se entera cuando algo
// llama a uno de sus propios métodos de auth (signIn*, signOut,
// setSession...), nunca por un cambio de cookie hecho por otra request en
// el mismo tab. Por eso esta action devuelve los tokens: el componente
// cliente los usa para llamar supabase.auth.setSession() sobre SU PROPIA
// instancia, lo que sí dispara onAuthStateChange (Header y cualquier otro
// listener se enteran al instante, sin recargar). Devolver access/refresh
// token acá es equivalente en exposición a lo que ya recibe el cliente en
// un signInWithPassword normal — no es un dato más sensible que eso.
export type VerifyRecoveryCodeState = ActionState & {
  session?: { accessToken: string; refreshToken: string }
}

// Sirve tanto para "Enviar Código" como para "Reenviar Código" en
// /recuperar-contrasena (mismo patrón que
// requestPasswordVerificationCodeAction en account_auth_actions.ts, pero
// sin sesión previa: el email viene del formulario, no de requireUser()).
// Nunca revela si el correo existe (SEC-03) — findAuthUserForRecovery
// nunca expone user_id/datos de auth.users al resultado de esta action, y
// la respuesta de éxito es idéntica exista o no la cuenta.
export async function requestAccountRecoveryCodeAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const email = (formData.get('email') as string | null)?.trim() ?? ''
    if (!email) return { error: 'Ingresa tu correo electrónico.' }
    if (!EMAIL_REGEX.test(email)) return { error: 'El correo electrónico no es válido.' }

    // SEC-03: límite por IP + por email (normalizado a minúsculas, mismo
    // patrón que discount_code_actions.ts — evita evadir el cubo por email
    // variando mayúsculas). Endpoint público sin sesión que dispara un
    // correo real: sin límite, es un vector de enumeración de cuentas y de
    // spam. failOpen: false (a diferencia del resto de rate limits del
    // proyecto) — este SÍ es un endpoint de autenticación, el caso que
    // lib/security/rate_limit.ts ya señala explícitamente como el que
    // debería fallar cerrado si la RPC de rate limiting no responde.
    const emailKey = email.toLowerCase()
    const [ipRl, emailRl] = await Promise.all([
      withIpRateLimit('account-recovery-request', 5, 600, { failOpen: false }),
      checkRateLimit({ key: `account-recovery-request-email:${emailKey}`, max: 5, windowSeconds: 3600, failOpen: false }),
    ])
    if (!ipRl.allowed || !emailRl.allowed) return { error: RATE_LIMITED_MESSAGE }

    const account = await findAuthUserForRecovery(email)
    // SEC-03: nunca revelar si la cuenta existe — misma respuesta de éxito
    // que si el código se hubiera enviado de verdad.
    if (!account) return { success: CODE_REQUEST_SUCCESS }

    let code: string
    try {
      code = await issuePasswordVerificationCode(account.userId, 'account_recovery')
    } catch (err) {
      // SEC-03: si ya había un código vigente (cooldown de 60s, ver
      // account_verification_service.ts), NO se distingue este caso del de
      // "código recién enviado" — devolver el mensaje específico de cooldown
      // acá permitiría enumerar cuentas enviando dos solicitudes seguidas
      // para el mismo correo (una cuenta inexistente jamás produce este
      // mensaje, porque nunca llega a esta línea). La UI de
      // /recuperar-contrasena no depende de este texto para su cuenta
      // regresiva — usa su propio temporizador local de 60s tras cualquier
      // éxito (ver RecuperarContrasenaPage), así que unificar la respuesta
      // acá no cambia el comportamiento visible para un usuario legítimo.
      if (err instanceof AppError && err.code === 'COOLDOWN_ACTIVE') {
        return { success: CODE_REQUEST_SUCCESS }
      }
      throw err
    }

    const result = await sendPasswordVerificationCodeEmail(email, code)
    if (!result.ok) {
      console.error(`Error enviando código de recuperación a ${email}:`, result.error)
      return { error: 'No pudimos enviar el código. Intenta nuevamente en unos minutos.' }
    }

    return { success: CODE_REQUEST_SUCCESS }
  } catch (err) {
    return { error: errorMessage(err, 'No pudimos enviar el código. Intenta nuevamente en unos minutos.') }
  }
}

// Verifica el código (server-side, nunca confía en el cliente) y, si es
// válido, crea una sesión REAL de Supabase Auth para esa cuenta exacta.
export async function verifyAccountRecoveryCodeAction(_prevState: VerifyRecoveryCodeState, formData: FormData): Promise<VerifyRecoveryCodeState> {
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
    // SEC-03: mismo mensaje que "código inválido" (no uno distinto de
    // "cuenta no registrada") — de lo contrario, un atacante podría llamar
    // esta action directamente (sin pasar por requestAccountRecoveryCodeAction)
    // con un email adivinado + un código cualquiera, y la respuesta distinta
    // le revelaría si esa cuenta existe.
    if (!account) return { error: CODE_INVALID_ERROR }

    try {
      await verifyAndConsumePasswordCode(account.userId, code, 'account_recovery')
    } catch (err) {
      if (err instanceof AppError && err.code === 'CODE_INVALID') {
        return { error: CODE_INVALID_ERROR }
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
    const { data, error } = await supabase.auth.verifyOtp({ type: 'recovery', token_hash: account.hashedToken })
    if (error) throw new AppError('No se pudo iniciar tu sesión. Intenta nuevamente.', error.code ?? 'SESSION_CREATION_FAILED')
    if (!data.session) throw new AppError('No se pudo iniciar tu sesión. Intenta nuevamente.', 'SESSION_CREATION_FAILED')

    return {
      success: 'Acceso recuperado',
      session: { accessToken: data.session.access_token, refreshToken: data.session.refresh_token },
    }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al verificar el código') }
  }
}
