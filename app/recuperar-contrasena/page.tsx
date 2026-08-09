'use client'

import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { KeyRound } from 'lucide-react'
import { requestAccountRecoveryCodeAction, verifyAccountRecoveryCodeAction } from '@/lib/actions/account_recovery_actions'
import { useToast } from '@/contexts/ToastContext'
import { createClient } from '@/lib/supabase/client'
import FormAlert from '@/components/admin/FormAlert'

// Solo para la cuenta regresiva visual del botón "Reenviar Código" — el
// cooldown real se aplica en el servidor (ver
// lib/services/account_verification_service.ts, RESEND_COOLDOWN_SECONDS).
// Mismo valor/patrón que AuthenticationSection.tsx.
const RESEND_COOLDOWN_SECONDS = 60
const EMAIL_REGEX = /\S+@\S+\.\S+/

export default function RecuperarContrasenaPage() {
  const router = useRouter()
  const { showToast } = useToast()
  const supabase = createClient()

  const [step, setStep] = useState<'email' | 'code'>('email')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [emailError, setEmailError] = useState<string | undefined>()
  const [codeError, setCodeError] = useState<string | undefined>()
  const [alert, setAlert] = useState<{ error?: string; success?: string }>({})
  const [cooldown, setCooldown] = useState(0)
  const [isSending, startSending] = useTransition()
  const [isVerifying, startVerifying] = useTransition()

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = setTimeout(() => setCooldown((s) => s - 1), 1000)
    return () => clearTimeout(timer)
  }, [cooldown])

  function validateEmail(): string | null {
    if (!email.trim()) return 'Ingresa tu correo electrónico.'
    if (!EMAIL_REGEX.test(email.trim())) return 'El correo electrónico no es válido.'
    return null
  }

  function handleSendCode() {
    const validationError = validateEmail()
    setEmailError(validationError ?? undefined)
    if (validationError) return

    setAlert({})
    startSending(async () => {
      const formData = new FormData()
      formData.set('email', email.trim())

      const result = await requestAccountRecoveryCodeAction({}, formData)
      if (result.error) {
        setAlert({ error: result.error })
        return
      }

      setStep('code')
      setCooldown(RESEND_COOLDOWN_SECONDS)
      setAlert({ success: `Enviamos un código a ${email.trim()}.` })
    })
  }

  function handleResend() {
    setAlert({})
    startSending(async () => {
      const formData = new FormData()
      formData.set('email', email.trim())

      const result = await requestAccountRecoveryCodeAction({}, formData)
      if (result.error) {
        setAlert({ error: result.error })
        return
      }

      setCooldown(RESEND_COOLDOWN_SECONDS)
      setAlert({ success: `Enviamos un nuevo código a ${email.trim()}.` })
    })
  }

  function handleCodeChange(value: string) {
    setCode(value.replace(/\D/g, '').slice(0, 6))
    setCodeError(undefined)
  }

  function handleVerify(e: React.FormEvent) {
    e.preventDefault()

    if (!code) {
      setCodeError('Ingresa el código de 6 dígitos.')
      return
    }
    if (code.length < 6) {
      setCodeError('El código debe tener 6 dígitos.')
      return
    }
    setCodeError(undefined)
    setAlert({})

    startVerifying(async () => {
      const formData = new FormData()
      formData.set('email', email.trim())
      formData.set('code', code)

      const result = await verifyAccountRecoveryCodeAction({}, formData)
      if (result.error) {
        setAlert({ error: result.error })
        return
      }

      // La sesión ya quedó en las cookies (verifyOtp corrió server-side),
      // pero el GoTrueClient de ESTE navegador todavía no lo sabe — recién
      // se entera cuando llamamos a uno de sus propios métodos. setSession
      // sincroniza su estado en memoria y dispara onAuthStateChange, que es
      // exactamente lo que el Header (y cualquier otro componente) ya
      // escucha para saber si hay sesión — mismo mecanismo que login normal
      // con signInWithPassword, sin necesidad de recargar la página.
      if (result.session) {
        await supabase.auth.setSession({
          access_token: result.session.accessToken,
          refresh_token: result.session.refreshToken,
        })
      }

      showToast('¡Acceso recuperado correctamente! Recuerda que puedes actualizar tu contraseña en Mi Cuenta.', 'success')
      router.push('/')
      router.refresh()
    })
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-950">
      <div className="bg-white dark:bg-gray-900 p-8 rounded-2xl shadow-sm w-full max-w-md">
        <div className="flex items-center gap-3 mb-2">
          <div className="w-10 h-10 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center shrink-0">
            <KeyRound size={18} className="text-gray-400 dark:text-gray-500" />
          </div>
          <h1 className="text-2xl font-semibold">Recuperar contraseña</h1>
        </div>

        <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">
          {step === 'email'
            ? 'Ingresa el correo electrónico asociado a tu cuenta.'
            : `Ingresa el código de 6 dígitos que enviamos a ${email.trim()}.`}
        </p>

        <FormAlert error={alert.error} success={alert.success} />

        {step === 'email' ? (
          <>
            <label className="block text-sm font-medium mb-2">Correo electrónico</label>
            <input
              type="email"
              placeholder="tucorreo@ejemplo.com"
              value={email}
              onChange={(e) => { setEmail(e.target.value); setEmailError(undefined) }}
              onKeyDown={(e) => e.key === 'Enter' && handleSendCode()}
              className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black dark:focus:ring-gray-400 text-sm"
            />
            {emailError && <p className="text-xs text-red-600 dark:text-red-400 mt-1">{emailError}</p>}

            <button
              type="button"
              onClick={handleSendCode}
              disabled={isSending}
              className="w-full bg-black text-white py-3 rounded-lg hover:bg-gray-800 transition disabled:opacity-50 mt-4"
            >
              {isSending ? 'Enviando...' : 'Enviar Código'}
            </button>
          </>
        ) : (
          <form onSubmit={handleVerify} className="flex flex-col gap-1">
            <label className="block text-sm font-medium mb-2">Código de acceso</label>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => handleCodeChange(e.target.value)}
              maxLength={6}
              placeholder="000000"
              className="w-full max-w-[160px] border border-gray-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black dark:focus:ring-gray-400 text-sm tracking-[0.3em] text-center"
            />
            {codeError && <p className="text-xs text-red-600 dark:text-red-400 mt-1">{codeError}</p>}

            <button
              type="button"
              onClick={handleResend}
              disabled={isSending || cooldown > 0}
              className="text-left text-sm text-gray-600 hover:text-black dark:text-gray-400 dark:hover:text-gray-200 underline mt-2 disabled:opacity-50 disabled:no-underline disabled:cursor-not-allowed"
            >
              {isSending ? 'Reenviando...' : cooldown > 0 ? `Reenviar Código (${cooldown}s)` : 'Reenviar Código'}
            </button>

            <button
              type="submit"
              disabled={isVerifying}
              className="w-full bg-black text-white py-3 rounded-lg hover:bg-gray-800 transition disabled:opacity-50 mt-4"
            >
              {isVerifying ? 'Verificando...' : 'Verificar'}
            </button>
          </form>
        )}

        <p className="text-center text-sm text-gray-500 dark:text-gray-400 mt-6">
          <Link href="/login" className="underline">
            Volver a Iniciar sesión
          </Link>
        </p>
      </div>
    </div>
  )
}
