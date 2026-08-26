'use client'

import { useEffect, useId, useState, useTransition } from 'react'
import Link from 'next/link'
import { Mail } from 'lucide-react'
import { validateEmail } from '@/lib/auth/auth_form_validation'
import { requestNewsletterSubscriptionAction } from '@/lib/actions/newsletter_actions'

// Mismo motor para el Newsletter del Footer y el de Mi Cuenta (ver
// requisito "El Newsletter del Footer y el de /mi-cuenta deben compartir la
// misma lógica") — un solo componente, dos juegos de clases (variant) según
// el fondo donde vive: negro (Footer) o tarjeta blanca (Mi Cuenta,
// NewsletterAccountSection.tsx). La confirmación real ocurre fuera de este
// componente (el usuario hace clic en el botón del correo, ver
// app/newsletter/confirmar) — acá solo se dispara el envío y se muestra el
// aviso de "revisa tu correo".
type Variant = 'footer' | 'account'

const VARIANT_CLASSES: Record<
  Variant,
  {
    label: string
    input: string
    button: string
    linkText: string
    placeholderLink: string
    checkbox: string
    resendButton: string
    errorText: string
  }
> = {
  footer: {
    label: 'text-sm text-gray-600 dark:text-gray-300',
    input:
      'flex-1 min-w-0 rounded-full border border-gray-300 bg-white text-black placeholder-gray-500 px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-black/60 dark:border-transparent dark:focus:ring-white/60',
    button:
      'rounded-full bg-black text-white font-semibold px-6 py-2.5 text-sm hover:bg-gray-800 transition disabled:opacity-50 shrink-0 dark:bg-white dark:text-black dark:hover:bg-gray-200',
    linkText: 'underline hover:text-black dark:hover:text-white transition',
    placeholderLink: 'underline decoration-dotted text-gray-500 dark:text-gray-400 cursor-default',
    checkbox: 'mt-0.5 accent-black dark:accent-white shrink-0',
    resendButton: 'text-sm text-gray-600 hover:text-black dark:text-gray-300 dark:hover:text-white underline disabled:opacity-50 disabled:no-underline disabled:cursor-not-allowed',
    errorText: 'text-xs text-red-600 dark:text-red-400',
  },
  account: {
    label: 'text-sm text-gray-700 dark:text-gray-200',
    input:
      'flex-1 min-w-0 border border-gray-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black dark:focus:ring-gray-500 text-sm',
    button: 'rounded-full bg-black text-white hover:bg-gray-800 transition px-6 py-3 text-sm font-medium disabled:opacity-50 shrink-0',
    linkText: 'underline hover:text-black dark:hover:text-gray-200 transition',
    placeholderLink: 'underline decoration-dotted text-gray-500 cursor-default',
    checkbox: 'mt-0.5 accent-black shrink-0',
    resendButton:
      'text-sm text-gray-600 hover:text-black dark:text-gray-400 dark:hover:text-gray-100 underline disabled:opacity-50 disabled:no-underline disabled:cursor-not-allowed',
    errorText: 'text-xs text-red-600 dark:text-red-400',
  },
}

// Solo para la cuenta regresiva visual del botón "Reenviar correo de
// confirmación" — el cooldown real se aplica en el servidor (ver
// RESEND_COOLDOWN_SECONDS en lib/services/newsletter_confirmation_service.ts).
const RESEND_COOLDOWN_SECONDS = 60

type Step = 'form' | 'sent'

type NewsletterSubscribeFormProps = {
  variant: Variant
  defaultEmail?: string
}

export default function NewsletterSubscribeForm({ variant, defaultEmail }: NewsletterSubscribeFormProps) {
  const classes = VARIANT_CLASSES[variant]
  // Footer y el modal/Mi Cuenta (variant="account") pueden estar montados
  // a la vez en la misma página (ej. NewsletterPromoModal sobre el Footer)
  // — un id fijo duplicaría el atributo `id` en el DOM. useId() genera uno
  // único por instancia, como pide React para este caso.
  const nameInputId = useId()

  const [step, setStep] = useState<Step>('form')
  const [name, setName] = useState('')
  const [email, setEmail] = useState(defaultEmail ?? '')
  const [dataConsent, setDataConsent] = useState(false)
  const [termsConsent, setTermsConsent] = useState(false)

  const [nameError, setNameError] = useState<string | undefined>()
  const [emailError, setEmailError] = useState<string | undefined>()
  const [dataConsentError, setDataConsentError] = useState<string | undefined>()
  const [termsConsentError, setTermsConsentError] = useState<string | undefined>()
  const [alert, setAlert] = useState<{ error?: string; success?: string }>({})
  const [cooldown, setCooldown] = useState(0)
  const [isSending, startSending] = useTransition()

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = setTimeout(() => setCooldown((s) => s - 1), 1000)
    return () => clearTimeout(timer)
  }, [cooldown])

  function sendConfirmationEmail() {
    setAlert({})
    startSending(async () => {
      const formData = new FormData()
      formData.set('name', name.trim())
      formData.set('email', email.trim())
      formData.set('dataConsent', String(dataConsent))
      formData.set('termsConsent', String(termsConsent))

      const result = await requestNewsletterSubscriptionAction({}, formData)
      if (result.error) {
        setAlert({ error: result.error })
        return
      }

      setStep('sent')
      setCooldown(RESEND_COOLDOWN_SECONDS)
    })
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()

    const trimmedName = name.trim()
    const trimmedEmail = email.trim()
    const nameValidationError = trimmedName ? undefined : 'El nombre es requerido'
    const emailValidationError = validateEmail(trimmedEmail)
    const nextDataConsentError = dataConsent ? undefined : 'Debes autorizar el tratamiento de tus datos personales para continuar.'
    const nextTermsConsentError = termsConsent ? undefined : 'Debes certificar que conoces los términos y condiciones para continuar.'

    setNameError(nameValidationError)
    setEmailError(emailValidationError ?? undefined)
    setDataConsentError(nextDataConsentError)
    setTermsConsentError(nextTermsConsentError)

    if (nameValidationError || emailValidationError || nextDataConsentError || nextTermsConsentError) return

    sendConfirmationEmail()
  }

  function handleResend() {
    sendConfirmationEmail()
  }

  if (step === 'sent') {
    return (
      <div className={`flex flex-col gap-3 ${classes.label}`}>
        <div className="flex items-start gap-2">
          <Mail size={18} className="shrink-0 mt-0.5" />
          <span>
            Te hemos enviado un correo de confirmación a <strong>{email.trim()}</strong>. Revisa tu bandeja de entrada
            (y spam) y haz clic en el botón para confirmar tu suscripción.
          </span>
        </div>
        {alert.error && <p className={classes.errorText}>{alert.error}</p>}
        <button type="button" onClick={handleResend} disabled={isSending || cooldown > 0} className={`self-start ${classes.resendButton}`}>
          {isSending ? 'Reenviando...' : cooldown > 0 ? `Reenviar correo de confirmación (${cooldown}s)` : 'Reenviar correo de confirmación'}
        </button>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      {alert.error && <p className={classes.errorText}>{alert.error}</p>}

      <div className="flex flex-col gap-1">
        <label htmlFor={nameInputId} className={classes.label}>
          Nombre
        </label>
        <input
          id={nameInputId}
          type="text"
          value={name}
          onChange={(e) => {
            setName(e.target.value)
            setNameError(undefined)
          }}
          placeholder="Nombre"
          autoComplete="given-name"
          className={`w-full ${classes.input}`}
        />
        {nameError && <p className={classes.errorText}>{nameError}</p>}
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value)
            setEmailError(undefined)
          }}
          placeholder="tucorreo@ejemplo.com"
          aria-label="Correo electrónico"
          className={classes.input}
        />
        <button type="submit" disabled={isSending} className={classes.button}>
          {isSending ? 'Enviando...' : 'SUSCRIBIRME'}
        </button>
      </div>
      {emailError && <p className={classes.errorText}>{emailError}</p>}

      <label className={`flex items-start gap-2 ${classes.label} cursor-pointer`}>
        <input
          type="checkbox"
          checked={dataConsent}
          onChange={(e) => {
            setDataConsent(e.target.checked)
            setDataConsentError(undefined)
          }}
          className={classes.checkbox}
        />
        <span>
          Autorizo a Madcarmo el tratamiento de mis datos personales, de acuerdo a las finalidades de su política de
          tratamiento de datos personales. (
          <Link href="/politicas#tratamiento-datos" className={classes.linkText}>
            Consúltala aquí
          </Link>
          )
        </span>
      </label>
      {dataConsentError && <p className={`${classes.errorText} ml-6`}>{dataConsentError}</p>}

      <label className={`flex items-start gap-2 ${classes.label} cursor-pointer`}>
        <input
          type="checkbox"
          checked={termsConsent}
          onChange={(e) => {
            setTermsConsent(e.target.checked)
            setTermsConsentError(undefined)
          }}
          className={classes.checkbox}
        />
        <span>
          Certifico que he sido informado sobre los términos y condiciones de la página web (
          {/* Página de Términos y Condiciones todavía no existe (ver tarea) —
              a propósito NO es un <Link>: mostrarlo como texto con estilo de
              enlace pero sin href evita un 404. Cuando esa página exista,
              basta con reemplazar este <span> por <Link
              href="/terminos-y-condiciones">, mismo texto. */}
          <span className={classes.placeholderLink} title="Próximamente">
            Consulta aquí los términos y condiciones
          </span>
          )
        </span>
      </label>
      {termsConsentError && <p className={`${classes.errorText} ml-6`}>{termsConsentError}</p>}
    </form>
  )
}
