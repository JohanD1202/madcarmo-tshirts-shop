'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { KeyRound, Mail } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import {
  requestPasswordVerificationCodeAction,
  setAccountPasswordAction,
  requestEmailChangeVerificationCodeAction,
  confirmEmailChangeAction,
} from '@/lib/actions/account_auth_actions'
import { validateNewPassword, PASSWORD_FIELD_ERRORS, CONFIRM_PASSWORD_FIELD_ERRORS } from '@/lib/auth/password_rules'
import { validateEmail } from '@/lib/auth/auth_form_validation'
import { ALREADY_REGISTERED_ERROR, parseCooldownSeconds } from '@/lib/auth/verification_code_messages'
import { useResendCooldown } from '@/hooks/useResendCooldown'
import FormAlert from '@/components/admin/FormAlert'
import PasswordInput from '@/components/ui/PasswordInput'
import PasswordRequirementsList from '@/components/ui/PasswordRequirementsList'
import CodeInput from '@/components/ui/CodeInput'

// Cuánto dura el cooldown real en el servidor (ver RESEND_COOLDOWN_SECONDS
// en lib/services/verification_code_core.ts) — solo se usa acá para
// arrancar la cuenta regresiva justo después de un envío EXITOSO. Si en
// cambio el servidor rechaza por cooldown todavía activo, la cuenta
// regresiva arranca con el tiempo real que devuelve (ver
// parseCooldownSeconds), nunca con este valor fijo.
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
function validatePasswordFields(code: string, password: string, confirmPassword: string): FieldErrors {
  const errors: FieldErrors = {}

  if (!code) errors.code = 'Ingresa el código de verificación.'
  else if (!/^\d{6}$/.test(code)) errors.code = 'El código debe tener 6 dígitos.'

  const passwordError = validateNewPassword(password, confirmPassword)
  if (passwordError) {
    if (CONFIRM_PASSWORD_FIELD_ERRORS.has(passwordError)) errors.confirmPassword = passwordError
    else errors.password = passwordError
  }

  return errors
}

type EmailFieldErrors = { code?: string; newEmail?: string }

// "Inicia Sesión" en negrilla/subrayado y accionable — mismo texto exacto
// que ALREADY_REGISTERED_ERROR (ver verification_code_messages.ts), pero
// como JSX para poder incrustar el enlace. /login sin ?next: viene de Mi
// Cuenta, ya autenticado, así que no hay a dónde "volver" tras iniciar
// sesión con la otra cuenta.
const ALREADY_REGISTERED_ALERT = (
  <>
    Este correo ya está registrado, <Link href="/login" className="font-bold underline">Inicia Sesión</Link>.
  </>
)

function cooldownMessage(seconds: number): string {
  return `Espera ${seconds} segundo${seconds === 1 ? '' : 's'} antes de solicitar un nuevo código.`
}

// hasPassword es puramente un indicador de UI (qué texto/botón mostrar) —
// nunca se usa para autorización ni para validar nada del flujo. Ver el
// comentario extendido en app/mi-cuenta/autenticacion/page.tsx sobre por
// qué combina user.identities con user_metadata.has_password.
export default function AuthenticationSection({ hasPassword, email }: { hasPassword: boolean; email: string }) {
  const router = useRouter()
  const supabase = createClient()
  const [step, setStep] = useState<'idle' | 'code_sent'>('idle')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [alert, setAlert] = useState<{ error?: string; success?: string }>({})
  const [cooldown, setCooldown] = useResendCooldown()
  // true mientras el `cooldown` en curso viene de haber chocado contra el
  // límite real del servidor (no de un envío recién exitoso) — solo en ese
  // caso el mensaje de "Espera Ns..." se muestra como alerta viva; el envío
  // exitoso ya comunica el cooldown a través de la etiqueta del botón
  // "Reenviar Código (Ns)".
  const [cooldownAlertActive, setCooldownAlertActive] = useState(false)
  const [isSending, startSending] = useTransition()
  const [isSaving, startSaving] = useTransition()

  // Estado propio de la tarjeta "Correo" — independiente del de
  // "Contraseña" de arriba. 'idle': solo el botón "Cambiar Correo", el
  // input NO se muestra todavía. 'editing': el botón ya se presionó, ahora
  // se ve el input "Correo Nuevo" (nada se envía todavía). 'code_sent':
  // código ya enviado, mismo flujo de siempre.
  const [emailStep, setEmailStep] = useState<'idle' | 'editing' | 'code_sent'>('idle')
  const [newEmail, setNewEmail] = useState('')
  const [emailCode, setEmailCode] = useState('')
  const [emailFieldErrors, setEmailFieldErrors] = useState<EmailFieldErrors>({})
  const [emailAlert, setEmailAlert] = useState<{ error?: React.ReactNode; success?: string }>({})
  const [emailCooldown, setEmailCooldown] = useResendCooldown()
  const [emailCooldownAlertActive, setEmailCooldownAlertActive] = useState(false)
  const [isSendingEmailCode, startSendingEmailCode] = useTransition()
  const [isSavingEmail, startSavingEmail] = useTransition()

  function requestCode() {
    setAlert({})
    setCooldownAlertActive(false)
    startSending(async () => {
      const result = await requestPasswordVerificationCodeAction()
      if (result.error) {
        const remainingSeconds = parseCooldownSeconds(result.error)
        if (remainingSeconds !== null) {
          setCooldown(remainingSeconds)
          setCooldownAlertActive(true)
          return
        }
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
        else if (PASSWORD_FIELD_ERRORS.has(result.error)) setFieldErrors((prev) => ({ ...prev, password: result.error }))
        else if (CONFIRM_PASSWORD_FIELD_ERRORS.has(result.error)) setFieldErrors((prev) => ({ ...prev, confirmPassword: result.error }))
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

  function handleEmailCodeChange(value: string) {
    setEmailCode(value.replace(/\D/g, '').slice(0, 6))
    setEmailFieldErrors((prev) => ({ ...prev, code: undefined }))
  }

  // Primer click en "Cambiar Correo" (estado 'idle'): solo revela el input,
  // no envía nada todavía.
  function startEmailChange() {
    setEmailAlert({})
    setEmailFieldErrors({})
    setEmailStep('editing')
  }

  // Segundo click en "Cambiar Correo" (estado 'editing', input ya visible)
  // o "Reenviar Código" (estado 'code_sent'): valida y envía el código.
  function requestEmailChange() {
    setEmailAlert({})
    setEmailCooldownAlertActive(false)

    const trimmedEmail = newEmail.trim()
    const validationError = validateEmail(trimmedEmail)
    if (validationError) {
      setEmailFieldErrors({ newEmail: validationError })
      return
    }
    if (trimmedEmail.toLowerCase() === email.toLowerCase()) {
      setEmailFieldErrors({ newEmail: 'Ya estás usando esa dirección de correo.' })
      return
    }
    setEmailFieldErrors({})

    const wasResending = emailStep === 'code_sent'

    startSendingEmailCode(async () => {
      const formData = new FormData()
      formData.set('newEmail', trimmedEmail)

      const result = await requestEmailChangeVerificationCodeAction({}, formData)
      if (result.error) {
        const remainingSeconds = parseCooldownSeconds(result.error)
        if (remainingSeconds !== null) {
          setEmailCooldown(remainingSeconds)
          setEmailCooldownAlertActive(true)
          return
        }
        if (result.error === ALREADY_REGISTERED_ERROR) {
          setEmailAlert({ error: ALREADY_REGISTERED_ALERT })
          return
        }
        // El campo "Correo Nuevo" solo está visible en 'editing' — un error
        // de un reenvío disparado desde 'code_sent' (input ya oculto) debe
        // mostrarse en la alerta de arriba, siempre visible, o quedaría sin
        // mostrarse en ningún lado.
        if (wasResending) setEmailAlert({ error: result.error })
        else setEmailFieldErrors({ newEmail: result.error })
        return
      }

      setEmailStep('code_sent')
      setEmailCooldown(RESEND_COOLDOWN_SECONDS)
    })
  }

  // Vuelve al estado inicial sin aplicar ningún cambio — el código emitido
  // simplemente queda sin usar y expira solo (ver requestEmailChangeVerificationCodeAction),
  // el correo de la cuenta permanece exactamente igual.
  function cancelEmailChange() {
    setEmailStep('idle')
    setNewEmail('')
    setEmailCode('')
    setEmailFieldErrors({})
    setEmailAlert({})
  }

  function handleConfirmEmailChange(e: React.FormEvent) {
    e.preventDefault()
    setEmailAlert({})

    if (!emailCode) {
      setEmailFieldErrors({ code: 'Ingresa el código de verificación.' })
      return
    }
    if (!/^\d{6}$/.test(emailCode)) {
      setEmailFieldErrors({ code: 'El código debe tener 6 dígitos.' })
      return
    }

    startSavingEmail(async () => {
      const formData = new FormData()
      formData.set('code', emailCode)

      const result = await confirmEmailChangeAction({}, formData)
      if (result.error) {
        if (CODE_ERRORS.has(result.error)) setEmailFieldErrors({ code: result.error })
        else setEmailAlert({ error: result.error })
        return
      }

      // El correo ya cambió server-side (vía admin.updateUserById, ver
      // confirmEmailChangeAction) — el token de ESTA sesión en el navegador
      // todavía trae el correo viejo hasta que se refresca. refreshSession()
      // pide uno nuevo y dispara onAuthStateChange, que es exactamente lo
      // que el Header (menú de usuario) ya escucha para actualizar el
      // correo que muestra, sin duplicar ese estado acá.
      await supabase.auth.refreshSession()

      setEmailAlert({ success: result.success })
      setEmailStep('idle')
      setNewEmail('')
      setEmailCode('')
      setEmailFieldErrors({})
      router.refresh()
    })
  }

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 dark:bg-gray-900 dark:border-gray-800 p-6 sm:p-8">
      <h2 className="text-lg font-semibold mb-6">Autenticación</h2>

      <div className="border border-gray-200 dark:border-gray-800 rounded-xl p-5 max-w-2xl">
        <FormAlert
          error={cooldownAlertActive && cooldown > 0 ? cooldownMessage(cooldown) : alert.error}
          success={alert.success}
        />

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
          <div className="flex items-center gap-4 min-w-0 sm:flex-1">
            <div className="w-10 h-10 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center shrink-0">
              <KeyRound size={18} className="text-gray-400 dark:text-gray-500" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium">Contraseña</p>
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5 break-words">
                {step === 'code_sent'
                  ? `Se ha enviado un código de verificación a ${email}.`
                  : hasPassword
                    ? 'Ya tienes una contraseña definida para tu cuenta.'
                    : 'Usted todavía no tiene una contraseña definida'}
              </p>
            </div>
          </div>
          {step === 'idle' && (
            <button
              type="button"
              onClick={requestCode}
              disabled={isSending}
              className="w-full sm:w-auto text-center px-5 py-2.5 rounded-full text-sm font-medium border border-gray-300 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 transition shrink-0 disabled:opacity-50"
            >
              {isSending ? 'Enviando...' : hasPassword ? 'Cambiar contraseña' : 'Definir contraseña'}
            </button>
          )}
        </div>

        {step === 'code_sent' && (
          <form onSubmit={handleSubmit} className="flex flex-col gap-5 mt-6 pt-6 border-t border-gray-100 dark:border-gray-800">
            <div>
              <label className="block text-sm font-medium mb-2">Código</label>
              <CodeInput value={code} onChange={handleCodeChange} error={fieldErrors.code} />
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
              <PasswordInput
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value)
                  setFieldErrors((prev) => ({ ...prev, password: undefined }))
                }}
                className="w-full border border-gray-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black dark:focus:ring-gray-500 text-sm"
              />
              {fieldErrors.password && <p className="text-xs text-red-600 dark:text-red-400 mt-1">{fieldErrors.password}</p>}
              <PasswordRequirementsList password={password} />
            </div>

            <div>
              <label className="block text-sm font-medium mb-2">Confirmar Contraseña</label>
              <PasswordInput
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
              className="self-stretch sm:self-start text-center px-6 sm:px-8 py-3 rounded-full text-sm font-medium tracking-wide bg-black text-white hover:bg-gray-800 transition disabled:opacity-50"
            >
              {isSaving ? 'Guardando...' : 'Guardar Contraseña'}
            </button>
          </form>
        )}
      </div>

      <div className="border border-gray-200 dark:border-gray-800 rounded-xl p-5 max-w-2xl mt-5">
        <FormAlert
          error={emailCooldownAlertActive && emailCooldown > 0 ? cooldownMessage(emailCooldown) : emailAlert.error}
          success={emailAlert.success}
        />

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
          <div className="flex items-center gap-4 min-w-0 sm:flex-1">
            <div className="w-10 h-10 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center shrink-0">
              <Mail size={18} className="text-gray-400 dark:text-gray-500" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium">Correo</p>
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5 break-words">
                {emailStep === 'code_sent' ? `Se ha enviado un código de verificación a ${newEmail.trim()}.` : email}
              </p>
            </div>
          </div>
          {emailStep === 'idle' && (
            <button
              type="button"
              onClick={startEmailChange}
              className="w-full sm:w-auto text-center px-5 py-2.5 rounded-full text-sm font-medium border border-gray-300 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 transition shrink-0"
            >
              Cambiar Correo
            </button>
          )}
        </div>

        {emailStep === 'editing' && (
          <div className="flex flex-col gap-5 mt-6 pt-6 border-t border-gray-100 dark:border-gray-800">
            <div>
              <label className="block text-sm font-medium mb-2">Correo Nuevo</label>
              <input
                type="email"
                value={newEmail}
                onChange={(e) => {
                  setNewEmail(e.target.value)
                  setEmailFieldErrors((prev) => ({ ...prev, newEmail: undefined }))
                }}
                placeholder="nuevo@correo.com"
                className="w-full border border-gray-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black dark:focus:ring-gray-500 text-sm"
              />
              {emailFieldErrors.newEmail && <p className="text-xs text-red-600 dark:text-red-400 mt-1">{emailFieldErrors.newEmail}</p>}
            </div>

            <button
              type="button"
              onClick={requestEmailChange}
              disabled={isSendingEmailCode}
              className="self-stretch sm:self-start text-center px-6 sm:px-8 py-3 rounded-full text-sm font-medium tracking-wide bg-black text-white hover:bg-gray-800 transition disabled:opacity-50"
            >
              {isSendingEmailCode ? 'Enviando...' : 'Cambiar Correo'}
            </button>
          </div>
        )}

        {emailStep === 'code_sent' && (
          <form onSubmit={handleConfirmEmailChange} className="flex flex-col gap-5 mt-6 pt-6 border-t border-gray-100 dark:border-gray-800">
            <div>
              <label className="block text-sm font-medium mb-2">Código</label>
              <CodeInput value={emailCode} onChange={handleEmailCodeChange} error={emailFieldErrors.code} />
              <button
                type="button"
                onClick={requestEmailChange}
                disabled={isSendingEmailCode || emailCooldown > 0}
                className="block text-sm text-gray-600 hover:text-black dark:text-gray-400 dark:hover:text-gray-100 underline mt-2 disabled:opacity-50 disabled:no-underline disabled:cursor-not-allowed"
              >
                {isSendingEmailCode ? 'Reenviando...' : emailCooldown > 0 ? `Reenviar Código (${emailCooldown}s)` : 'Reenviar Código'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={cancelEmailChange}
                disabled={isSavingEmail}
                className="px-6 sm:px-8 py-3 rounded-full text-sm font-medium border border-gray-300 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 transition disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSavingEmail}
                className="px-6 sm:px-8 py-3 rounded-full text-sm font-medium tracking-wide bg-black text-white hover:bg-gray-800 transition disabled:opacity-50"
              >
                {isSavingEmail ? 'Guardando...' : 'Guardar'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
