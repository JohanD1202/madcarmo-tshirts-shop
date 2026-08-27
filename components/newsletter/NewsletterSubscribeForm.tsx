'use client'

import { useId, useState, useTransition } from 'react'
import Link from 'next/link'
import { CheckCircle2, Info } from 'lucide-react'
import { validateEmail } from '@/lib/auth/auth_form_validation'
import { requestNewsletterSubscriptionAction } from '@/lib/actions/newsletter_actions'

// Mismo motor para el Newsletter del Footer y el de Mi Cuenta (ver
// requisito "El Newsletter del Footer y el de /mi-cuenta deben compartir la
// misma lógica") — un solo componente, dos juegos de clases (variant) según
// el fondo donde vive: negro (Footer) o tarjeta blanca (Mi Cuenta,
// NewsletterAccountSection.tsx). La suscripción es inmediata (ver requisito
// "cambio del funcionamiento del Newsletter" — ya NO existe confirmación
// por enlace/correo): al enviar el formulario, requestNewsletterSubscriptionAction
// ya registra el email como suscrito y lo sincroniza con MailerLite antes
// de responder, así que acá solo se dispara el envío y se muestra el
// estado de éxito.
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
    errorText: 'text-xs text-red-600 dark:text-red-400',
  },
}

// 'already' es un estado FINAL distinto de 'success' (ver requisito
// "Newsletter: correo ya suscrito"): mismo formulario, pero cuando el
// correo ya estaba confirmado NO se muestra el mensaje genérico
// "¡Te has suscrito!" sino el mensaje específico que devuelve la Server
// Action (result.message). El backend ya garantizó que no se creó ningún
// duplicado ni se reenvió el correo de bienvenida.
type Step = 'form' | 'success' | 'already'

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
  const [alreadyMessage, setAlreadyMessage] = useState('')
  const [name, setName] = useState('')
  const [email, setEmail] = useState(defaultEmail ?? '')
  const [dataConsent, setDataConsent] = useState(false)
  const [termsConsent, setTermsConsent] = useState(false)

  const [nameError, setNameError] = useState<string | undefined>()
  const [emailError, setEmailError] = useState<string | undefined>()
  const [dataConsentError, setDataConsentError] = useState<string | undefined>()
  const [termsConsentError, setTermsConsentError] = useState<string | undefined>()
  const [alert, setAlert] = useState<{ error?: string; success?: string }>({})
  // Viene de la respuesta de requestNewsletterSubscriptionAction (nunca de
  // un valor propio del cliente ni hardcodeado acá) — ver comentario de esa
  // Server Action: es el mismo % que Admin -> Promociones tiene configurado
  // para el Newsletter en este momento. undefined si esa lectura falló en
  // el servidor: en ese caso simplemente no se muestra la línea del cupón.
  const [discountPercentage, setDiscountPercentage] = useState<number | undefined>()
  const [isSending, startSending] = useTransition()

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

    setAlert({})
    startSending(async () => {
      const formData = new FormData()
      formData.set('name', trimmedName)
      formData.set('email', trimmedEmail)
      formData.set('dataConsent', String(dataConsent))
      formData.set('termsConsent', String(termsConsent))

      const result = await requestNewsletterSubscriptionAction({}, formData)
      if (result.error) {
        setAlert({ error: result.error })
        return
      }

      // Correo ya suscrito: mensaje específico, nunca el genérico de éxito.
      if (result.alreadySubscribed) {
        setAlreadyMessage(result.message ?? '')
        setStep('already')
        return
      }

      setDiscountPercentage(result.discountPercentage)
      setStep('success')
    })
  }

  if (step === 'success') {
    return (
      <div className={`flex flex-col gap-1 ${classes.label}`}>
        <div className="flex items-start gap-2">
          <CheckCircle2 size={18} className="shrink-0 mt-0.5 text-green-600 dark:text-green-500" />
          <span>¡Te has suscrito al Newsletter de Madcarmo!</span>
        </div>
        {typeof discountPercentage === 'number' && (
          <p className="ml-6">
            Te hemos enviado a tu correo un cupón de descuento con el {discountPercentage}% para tu próxima compra.
          </p>
        )}
      </div>
    )
  }

  if (step === 'already') {
    return (
      <div className={`flex items-start gap-2 ${classes.label}`}>
        <Info size={18} className="shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
        <span>{alreadyMessage}</span>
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
