'use client'

import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { KeyRound } from 'lucide-react'
import { requestPasswordVerificationCodeAction, setAccountPasswordAction } from '@/lib/actions/account_auth_actions'
import FormAlert from '@/components/admin/FormAlert'

// Solo para la cuenta regresiva visual del botón "Reenviar Código" — el
// cooldown real se aplica en el servidor (ver
// lib/services/account_verification_service.ts, RESEND_COOLDOWN_SECONDS).
const RESEND_COOLDOWN_SECONDS = 60

type FieldErrors = { code?: string; password?: string; confirmPassword?: string }

// Mapeo exacto (no heurística por substring) de los mensajes que devuelve
// setAccountPasswordAction al campo bajo el que deben mostrarse — varios
// contienen la palabra "contraseña", así que un match parcial confundiría
// el de password con el de confirmPassword.
const CODE_ERRORS = new Set([
  'Ingresa el código de verificación.',
  'El código debe tener 6 dígitos.',
  'El código no es correcto.',
  'El código ha expirado. Solicita uno nuevo.',
])
const PASSWORD_ERRORS = new Set([
  'Ingresa una nueva contraseña.',
  'La contraseña debe tener mínimo 8 caracteres.',
  'La contraseña debe contener al menos un número.',
  'La contraseña debe contener al menos una letra mayúscula.',
])
const CONFIRM_PASSWORD_ERRORS = new Set(['Confirma tu contraseña.', 'Las contraseñas no coinciden.'])

function validatePasswordFields(code: string, password: string, confirmPassword: string): FieldErrors {
  const errors: FieldErrors = {}

  if (!code) errors.code = 'Ingresa el código de verificación.'
  else if (!/^\d{6}$/.test(code)) errors.code = 'El código debe tener 6 dígitos.'

  if (!password) errors.password = 'Ingresa una nueva contraseña.'
  else if (password.length < 8) errors.password = 'La contraseña debe tener mínimo 8 caracteres.'
  else if (!/[0-9]/.test(password)) errors.password = 'La contraseña debe contener al menos un número.'
  else if (!/[A-Z]/.test(password)) errors.password = 'La contraseña debe contener al menos una letra mayúscula.'

  if (!confirmPassword) errors.confirmPassword = 'Confirma tu contraseña.'
  else if (password !== confirmPassword) errors.confirmPassword = 'Las contraseñas no coinciden.'

  return errors
}

// hasPassword es puramente un indicador de UI (qué texto/botón mostrar) —
// nunca se usa para autorización ni para validar nada del flujo. Ver el
// comentario extendido en app/mi-cuenta/autenticacion/page.tsx sobre por
// qué combina user.identities con user_metadata.has_password.
export default function AuthenticationSection({ hasPassword, email }: { hasPassword: boolean; email: string }) {
  const router = useRouter()
  const [step, setStep] = useState<'idle' | 'code_sent'>('idle')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [alert, setAlert] = useState<{ error?: string; success?: string }>({})
  const [cooldown, setCooldown] = useState(0)
  const [isSending, startSending] = useTransition()
  const [isSaving, startSaving] = useTransition()

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = setTimeout(() => setCooldown((s) => s - 1), 1000)
    return () => clearTimeout(timer)
  }, [cooldown])

  function requestCode() {
    setAlert({})
    startSending(async () => {
      const result = await requestPasswordVerificationCodeAction()
      if (result.error) {
        setAlert({ error: result.error })
        return
      }
      setStep('code_sent')
      setCooldown(RESEND_COOLDOWN_SECONDS)
    })
  }

  function handleCodeChange(value: string) {
    setCode(value.replace(/\D/g, '').slice(0, 6))
    setFieldErrors((prev) => ({ ...prev, code: undefined }))
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setAlert({})

    const errors = validatePasswordFields(code, password, confirmPassword)
    setFieldErrors(errors)
    if (Object.keys(errors).length > 0) return

    const formData = new FormData()
    formData.set('code', code)
    formData.set('password', password)
    formData.set('confirmPassword', confirmPassword)

    startSaving(async () => {
      const result = await setAccountPasswordAction({}, formData)

      if (result.error) {
        if (CODE_ERRORS.has(result.error)) setFieldErrors((prev) => ({ ...prev, code: result.error }))
        else if (PASSWORD_ERRORS.has(result.error)) setFieldErrors((prev) => ({ ...prev, password: result.error }))
        else if (CONFIRM_PASSWORD_ERRORS.has(result.error)) setFieldErrors((prev) => ({ ...prev, confirmPassword: result.error }))
        else setAlert({ error: result.error })
        return
      }

      setAlert({ success: result.success })
      setStep('idle')
      setCode('')
      setPassword('')
      setConfirmPassword('')
      setFieldErrors({})
      router.refresh()
    })
  }

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 dark:bg-gray-900 dark:border-gray-800 p-6 sm:p-8">
      <h2 className="text-lg font-semibold mb-6">Autenticación</h2>

      <div className="border border-gray-200 dark:border-gray-800 rounded-xl p-5 max-w-2xl">
        <FormAlert error={alert.error} success={alert.success} />

        <div className="flex items-center gap-4">
          <div className="w-10 h-10 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center shrink-0">
            <KeyRound size={18} className="text-gray-400 dark:text-gray-500" />
          </div>
          <div className="flex-1">
            <p className="text-sm font-medium">Contraseña</p>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
              {step === 'code_sent'
                ? `Se ha enviado un código de verificación a ${email}.`
                : hasPassword
                  ? 'Ya tienes una contraseña definida para tu cuenta.'
                  : 'Usted todavía no tiene una contraseña definida'}
            </p>
          </div>
          {step === 'idle' && (
            <button
              type="button"
              onClick={requestCode}
              disabled={isSending}
              className="px-5 py-2.5 rounded-full text-sm font-medium border border-gray-300 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 transition shrink-0 disabled:opacity-50"
            >
              {isSending ? 'Enviando...' : hasPassword ? 'Cambiar contraseña' : 'Definir contraseña'}
            </button>
          )}
        </div>

        {step === 'code_sent' && (
          <form onSubmit={handleSubmit} className="flex flex-col gap-5 mt-6 pt-6 border-t border-gray-100 dark:border-gray-800">
            <div>
              <label className="block text-sm font-medium mb-2">Código</label>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => handleCodeChange(e.target.value)}
                maxLength={6}
                placeholder="000000"
                className="w-full max-w-[160px] border border-gray-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black dark:focus:ring-gray-500 text-sm tracking-[0.3em] text-center"
              />
              {fieldErrors.code && <p className="text-xs text-red-600 dark:text-red-400 mt-1">{fieldErrors.code}</p>}
              <button
                type="button"
                onClick={requestCode}
                disabled={isSending || cooldown > 0}
                className="block text-sm text-gray-600 hover:text-black dark:text-gray-400 dark:hover:text-gray-100 underline mt-2 disabled:opacity-50 disabled:no-underline disabled:cursor-not-allowed"
              >
                {isSending ? 'Reenviando...' : cooldown > 0 ? `Reenviar Código (${cooldown}s)` : 'Reenviar Código'}
              </button>
            </div>

            <div>
              <label className="block text-sm font-medium mb-2">Nueva Contraseña</label>
              <input
                type="password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value)
                  setFieldErrors((prev) => ({ ...prev, password: undefined }))
                }}
                className="w-full border border-gray-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black dark:focus:ring-gray-500 text-sm"
              />
              {fieldErrors.password && <p className="text-xs text-red-600 dark:text-red-400 mt-1">{fieldErrors.password}</p>}
              <ul className="text-xs text-gray-400 dark:text-gray-500 mt-2 list-disc list-inside space-y-0.5">
                <li>Mínimo 8 caracteres</li>
                <li>1 número</li>
                <li>1 letra mayúscula</li>
              </ul>
            </div>

            <div>
              <label className="block text-sm font-medium mb-2">Confirmar Contraseña</label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value)
                  setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }))
                }}
                className="w-full border border-gray-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black dark:focus:ring-gray-500 text-sm"
              />
              {fieldErrors.confirmPassword && <p className="text-xs text-red-600 dark:text-red-400 mt-1">{fieldErrors.confirmPassword}</p>}
            </div>

            <button
              type="submit"
              disabled={isSaving}
              className="self-start px-8 py-3 rounded-full text-sm font-medium tracking-wide bg-black text-white hover:bg-gray-800 transition disabled:opacity-50"
            >
              {isSaving ? 'Guardando...' : 'Guardar Contraseña'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
