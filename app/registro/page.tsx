'use client'

import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { useState, useTransition } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { getSafeRedirectPath } from '@/lib/utils/safe_redirect'
import { validateEmail, translateAuthError } from '@/lib/auth/auth_form_validation'
import { validateNewPasswordNoConfirm } from '@/lib/auth/password_rules'
import { requestSignupVerificationCodeAction, verifySignupCodeAction } from '@/lib/actions/account_signup_actions'
import { parseCooldownSeconds } from '@/lib/auth/verification_code_messages'
import { useResendCooldown } from '@/hooks/useResendCooldown'
import PasswordInput from '@/components/ui/PasswordInput'
import PasswordRequirementsList from '@/components/ui/PasswordRequirementsList'
import CodeInput from '@/components/ui/CodeInput'
import FormAlert from '@/components/admin/FormAlert'

// Cuánto dura el cooldown real en el servidor (ver RESEND_COOLDOWN_SECONDS
// en lib/services/verification_code_core.ts) — solo se usa para arrancar
// la cuenta regresiva justo después de un envío EXITOSO. Si el servidor
// rechaza por cooldown todavía activo, la cuenta regresiva arranca con el
// tiempo real que devuelve (ver parseCooldownSeconds), nunca con este fijo.
const RESEND_COOLDOWN_SECONDS = 60

export default function RegistroPage() {
  const supabase = createClient()
  const router = useRouter()
  const searchParams = useSearchParams()
  // Mismo patrón que /login: preserva a dónde volver tras crear la cuenta
  // (ej. ?next=/carrito desde el paso 3 del checkout, ver DeliveryMethodStep).
  const safeNext = getSafeRedirectPath(searchParams.get('next'))
  const nextParam = searchParams.get('next')
  const loginHref = nextParam ? `/login?next=${encodeURIComponent(nextParam)}` : '/login'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [step, setStep] = useState<'idle' | 'code_sent'>('idle')
  const [error, setError] = useState('')
  const [cooldown, setCooldown] = useResendCooldown()
  // true mientras el `cooldown` en curso viene de haber chocado contra el
  // límite real del servidor (no de un envío recién exitoso) — solo en ese
  // caso se muestra "Espera Ns..." como alerta viva; el envío exitoso ya
  // comunica el cooldown a través de la etiqueta del botón "Reenviar
  // Código (Ns)".
  const [cooldownAlertActive, setCooldownAlertActive] = useState(false)
  const [isSending, startSending] = useTransition()
  const [isConfirming, startConfirming] = useTransition()

  function requestCode() {
    const validationError = validateEmail(email) ?? validateNewPasswordNoConfirm(password)
    if (validationError) return setError(validationError)

    setError('')
    setCooldownAlertActive(false)
    startSending(async () => {
      const formData = new FormData()
      formData.set('email', email)
      formData.set('password', password)

      const result = await requestSignupVerificationCodeAction({}, formData)
      if (result.error) {
        const remainingSeconds = parseCooldownSeconds(result.error)
        if (remainingSeconds !== null) {
          setCooldown(remainingSeconds)
          setCooldownAlertActive(true)
          return
        }
        setError(result.error)
        return
      }

      setStep('code_sent')
      setCooldown(RESEND_COOLDOWN_SECONDS)
    })
  }

  function handleCodeChange(value: string) {
    setCode(value.replace(/\D/g, '').slice(0, 6))
    setError('')
    setCooldownAlertActive(false)
  }

  async function handleCompleteRegistration() {
    if (!/^\d{6}$/.test(code)) return setError('El código debe tener 6 dígitos.')

    setError('')
    setCooldownAlertActive(false)
    startConfirming(async () => {
      const formData = new FormData()
      formData.set('email', email)
      formData.set('password', password)
      formData.set('code', code)

      const result = await verifySignupCodeAction({}, formData)
      if (result.error) {
        setError(result.error)
        return
      }

      // El código ya confirmó el correo server-side (ver
      // verifySignupCodeAction) — acá se inicia sesión con el mismo call
      // que ya usa /login, reusando el mecanismo existente en vez de
      // inventar uno nuevo basado en tokens.
      const { error: signInError } = await supabase.auth.signInWithPassword({ email, password })
      if (signInError) {
        setError(translateAuthError(signInError.message))
        return
      }

      router.push(safeNext)
      router.refresh()
    })
  }

  async function handleGoogle() {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}` }
    })

    if (error) setError(translateAuthError(error.message))
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-950">
      <div className="bg-white dark:bg-gray-900 p-8 rounded-2xl shadow-sm w-full max-w-md">

        <h1 className="text-2xl font-semibold mb-6">
          Crear cuenta
        </h1>

        {/* SEC-08: ya no existe una rama para "correo ya registrado" — el
            servidor responde exactamente igual exista o no la cuenta (ver
            account_signup_actions.ts), así que este componente no puede ni
            debe intentar detectar ese caso a partir del mensaje de error.
            Quien ya tiene cuenta encuentra el enlace "Inicia sesión" abajo,
            visible siempre, sin depender del resultado del envío. Reutiliza
            FormAlert (mismo componente que ya usa /recuperar-contrasena)
            en vez de un <p> propio duplicado. */}
        <FormAlert
          error={
            cooldownAlertActive && cooldown > 0
              ? `Espera ${cooldown} segundo${cooldown === 1 ? '' : 's'} antes de solicitar un nuevo código.`
              : error || undefined
          }
        />

        <input
          type="email"
          placeholder="Email"
          value={email}
          disabled={step === 'code_sent'}
          onChange={e => { setEmail(e.target.value); setError(''); setCooldownAlertActive(false) }}
          className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-4 py-3 mb-3 outline-none focus:ring-2 focus:ring-black dark:focus:ring-gray-400 disabled:opacity-60"
        />
        <div className="mb-4">
          <PasswordInput
            placeholder="Contraseña"
            value={password}
            disabled={step === 'code_sent'}
            onChange={e => { setPassword(e.target.value); setError(''); setCooldownAlertActive(false) }}
            onKeyDown={e => e.key === 'Enter' && step === 'idle' && requestCode()}
            className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black dark:focus:ring-gray-400 disabled:opacity-60"
          />
          <PasswordRequirementsList password={password} />
        </div>

        {step === 'code_sent' && (
          <div className="mb-4">
            <label className="block text-sm font-medium mb-2">Código de verificación</label>
            <p className="text-sm text-gray-500 dark:text-gray-400 mb-2">
              Enviamos un código de 6 dígitos a {email}.
            </p>
            <CodeInput value={code} onChange={handleCodeChange} />
            <button
              type="button"
              onClick={requestCode}
              disabled={isSending || cooldown > 0}
              className="block text-sm text-gray-600 hover:text-black dark:text-gray-400 dark:hover:text-gray-100 underline mt-2 disabled:opacity-50 disabled:no-underline disabled:cursor-not-allowed"
            >
              {isSending ? 'Reenviando...' : cooldown > 0 ? `Reenviar Código (${cooldown}s)` : 'Reenviar Código'}
            </button>
          </div>
        )}

        <button
          onClick={step === 'idle' ? requestCode : handleCompleteRegistration}
          disabled={step === 'idle' ? isSending : isConfirming || code.length !== 6}
          className="w-full bg-black text-white py-3 rounded-lg hover:bg-gray-800 transition disabled:opacity-50"
        >
          {step === 'idle'
            ? (isSending ? 'Enviando...' : 'Enviar código')
            : (isConfirming ? 'Verificando...' : 'Registrarme')}
        </button>

        <div className="flex items-center my-4">
          <div className="flex-1 h-px bg-gray-200 dark:bg-gray-700" />
          <span className="px-3 text-gray-400 dark:text-gray-500 text-sm">o</span>
          <div className="flex-1 h-px bg-gray-200 dark:bg-gray-700" />
        </div>

        <button
          onClick={handleGoogle}
          className="w-full border dark:border-gray-700 py-3 rounded-lg flex items-center justify-center gap-3 hover:bg-gray-50 dark:hover:bg-gray-800 transition"
        >
          <svg viewBox="0 0 24 24" className="w-5 h-5">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/>
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
          </svg>
          Continuar con Google
        </button>

        {/* Único lugar seguro (SEC-08) para orientar a quien ya tiene cuenta:
            se muestra SIEMPRE, igual para todos, sin depender de si el
            correo ingresado ya existe o no — así nunca revela esa
            información. Copy reforzado a pedido del usuario. */}
        <p className="text-center text-sm text-gray-500 dark:text-gray-400 mt-6">
          ¿Ya tienes una cuenta en Madcarmo?
          <Link href={loginHref} className="ml-1 font-medium underline">
            Inicia sesión
          </Link>
        </p>

      </div>
    </div>
  )
}
