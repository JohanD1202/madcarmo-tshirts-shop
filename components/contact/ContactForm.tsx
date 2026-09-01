'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { CheckCircle2, AlertTriangle } from 'lucide-react'
import {
  PQRSF_CASE_TYPE_OPTIONS,
  PQRSF_DOCUMENT_TYPE_OPTIONS,
  PQRSF_REASON_OPTIONS,
} from '@/lib/pqrsf/pqrsf_constants'
import {
  validatePqrsfInput,
  hasPqrsfErrors,
  type PqrsfFormInput,
  type PqrsfValidationErrors,
} from '@/lib/pqrsf/pqrsf_validation'
import { submitPqrsfAction, type PqrsfSubmitState } from '@/lib/actions/pqrsf_actions'
import CopyReferenceButton from '@/components/ui/CopyReferenceButton'

// Formulario de Contacto / PQRSF. El botón ENVIAR ejecuta el proceso real:
// validación (cliente + servidor), creación en Supabase con radicado y
// correo de confirmación por Resend (ver lib/actions/pqrsf_actions.ts).
//
// Funciona con o sin sesión (FASE 11): la Server Action resuelve el
// profile_id desde la sesión del servidor si existe, nunca desde el
// formulario. Sin autocompletado en esta fase.

type ContactFormState = PqrsfFormInput & {
  newsletterOptIn: boolean
}

const INITIAL_STATE: ContactFormState = {
  fullName: '',
  documentType: '',
  documentNumber: '',
  email: '',
  phone: '',
  caseType: '',
  reason: '',
  subject: '',
  details: '',
  acceptedTerms: false,
  newsletterOptIn: false,
}

// Mismas clases que el resto de formularios del sitio (components/checkout/
// BuyerInfoForm) — no se introduce un estilo nuevo.
const FIELD_BASE =
  'w-full border rounded-lg px-4 py-3 text-sm outline-none focus:ring-2 dark:bg-gray-900 dark:text-gray-100'
const FIELD_OK = 'border-gray-300 dark:border-gray-700 focus:ring-black dark:focus:ring-gray-500'
const FIELD_ERR = 'border-red-400 focus:ring-red-400 dark:border-red-500'

function fieldClass(hasError: boolean, extra = ''): string {
  return `${FIELD_BASE} ${hasError ? FIELD_ERR : FIELD_OK} ${extra}`.trim()
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null
  return <p className="mt-1 text-xs text-red-600 dark:text-red-400">{message}</p>
}

function RequiredLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="mb-2 block text-sm font-medium">
      {children} <span className="text-red-600 dark:text-red-400">*</span>
    </span>
  )
}

export default function ContactForm() {
  const [form, setForm] = useState<ContactFormState>(INITIAL_STATE)
  const [errors, setErrors] = useState<PqrsfValidationErrors>({})
  const [banner, setBanner] = useState<string | null>(null)
  const [result, setResult] = useState<PqrsfSubmitState | null>(null)
  const [isPending, startTransition] = useTransition()

  function setField<K extends keyof ContactFormState>(field: K, value: ContactFormState[K]) {
    setForm((prev) => ({ ...prev, [field]: value }))
    // Limpia el error de ESE campo al editarlo (feedback menos ruidoso).
    setErrors((prev) => {
      if (!(field in prev)) return prev
      const next = { ...prev }
      delete next[field as keyof PqrsfValidationErrors]
      return next
    })
    setBanner(null)
  }

  function handleSubmit() {
    if (isPending) return // evita doble envío accidental (FASE 14)

    const input: PqrsfFormInput = {
      fullName: form.fullName,
      documentType: form.documentType,
      documentNumber: form.documentNumber,
      email: form.email,
      phone: form.phone,
      caseType: form.caseType,
      reason: form.reason,
      subject: form.subject,
      details: form.details,
      acceptedTerms: form.acceptedTerms,
    }

    // Validación en el navegador (feedback inmediato). El servidor la
    // vuelve a hacer — es la autoritativa.
    const clientErrors = validatePqrsfInput(input)
    if (hasPqrsfErrors(clientErrors)) {
      setErrors(clientErrors)
      setBanner('Revisa los campos marcados e inténtalo de nuevo.')
      return
    }
    setErrors({})
    setBanner(null)

    startTransition(async () => {
      const formData = new FormData()
      formData.set('fullName', input.fullName)
      formData.set('documentType', input.documentType)
      formData.set('documentNumber', input.documentNumber)
      formData.set('email', input.email)
      formData.set('phone', input.phone)
      formData.set('caseType', input.caseType)
      formData.set('reason', input.reason)
      formData.set('subject', input.subject)
      formData.set('details', input.details)
      formData.set('acceptedTerms', String(input.acceptedTerms))
      formData.set('newsletterOptIn', String(form.newsletterOptIn))

      const res = await submitPqrsfAction({}, formData)

      if (res.radicado) {
        setResult(res)
        return
      }
      // Error: se conserva el formulario tal cual (FASE 14).
      if (res.fieldErrors) setErrors(res.fieldErrors)
      setBanner(res.error ?? 'No pudimos registrar tu solicitud. Inténtalo de nuevo.')
    })
  }

  // ---------- Pantalla de confirmación ----------
  if (result?.radicado) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-2xl border border-gray-200 bg-white p-8 text-center dark:border-gray-800 dark:bg-gray-900">
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-gray-100 dark:bg-gray-800">
          <CheckCircle2 size={28} className="text-black dark:text-gray-100" />
        </span>
        <h2 className="text-xl font-semibold">¡Solicitud recibida!</h2>
        <p className="text-sm text-gray-600 dark:text-gray-400">
          Hemos recibido correctamente tu solicitud.
        </p>
        <div className="w-full rounded-xl bg-gray-50 px-5 py-4 dark:bg-gray-800/60">
          <p className="text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400">
            Tu número de radicado
          </p>
          <div className="mt-1 flex items-center justify-center gap-2">
            <p className="text-lg font-semibold">{result.radicado}</p>
            <CopyReferenceButton reference={result.radicado} entityLabel="Radicado" />
          </div>
        </div>
        {result.emailWarning ? (
          <p className="flex items-start gap-2 text-sm text-amber-700 dark:text-amber-400">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            {result.emailWarning}
          </p>
        ) : (
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Te hemos enviado una confirmación al correo electrónico registrado. Conserva este número
            de radicado para futuras consultas.
          </p>
        )}
      </div>
    )
  }

  // ---------- Formulario ----------
  return (
    <form
      className="flex flex-col gap-5 text-left"
      onSubmit={(e) => {
        e.preventDefault()
        handleSubmit()
      }}
      noValidate
    >
      {banner && (
        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-400">
          {banner}
        </p>
      )}

      <label>
        <RequiredLabel>Nombre Completo</RequiredLabel>
        <input
          type="text"
          value={form.fullName}
          onChange={(e) => setField('fullName', e.target.value)}
          autoComplete="name"
          placeholder="Ej: Juan David Pérez Gómez"
          className={fieldClass(!!errors.fullName)}
        />
        <FieldError message={errors.fullName} />
      </label>

      <label>
        <RequiredLabel>Tipo de Documento</RequiredLabel>
        <select
          value={form.documentType}
          onChange={(e) => setField('documentType', e.target.value)}
          className={fieldClass(!!errors.documentType, 'bg-white')}
        >
          <option value="" disabled>
            Selecciona un tipo
          </option>
          {PQRSF_DOCUMENT_TYPE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <FieldError message={errors.documentType} />
      </label>

      <label>
        <RequiredLabel>Número de Documento</RequiredLabel>
        <input
          type="text"
          inputMode="numeric"
          value={form.documentNumber}
          onChange={(e) => setField('documentNumber', e.target.value)}
          placeholder="Ej: 1020304050"
          className={fieldClass(!!errors.documentNumber)}
        />
        <FieldError message={errors.documentNumber} />
      </label>

      <label>
        <RequiredLabel>Correo electrónico</RequiredLabel>
        <input
          type="email"
          value={form.email}
          onChange={(e) => setField('email', e.target.value)}
          autoComplete="email"
          placeholder="tucorreo@ejemplo.com"
          className={fieldClass(!!errors.email)}
        />
        <FieldError message={errors.email} />
      </label>

      <label>
        <RequiredLabel>Teléfono</RequiredLabel>
        <input
          type="tel"
          value={form.phone}
          onChange={(e) => setField('phone', e.target.value)}
          autoComplete="tel"
          placeholder="Ej: 3001234567"
          className={fieldClass(!!errors.phone)}
        />
        <FieldError message={errors.phone} />
      </label>

      <label>
        <RequiredLabel>Tipo de Caso</RequiredLabel>
        <select
          value={form.caseType}
          onChange={(e) => setField('caseType', e.target.value)}
          className={fieldClass(!!errors.caseType, 'bg-white')}
        >
          <option value="" disabled>
            Selecciona un tipo de caso
          </option>
          {PQRSF_CASE_TYPE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <FieldError message={errors.caseType} />
      </label>

      <label>
        <RequiredLabel>Motivo</RequiredLabel>
        <select
          value={form.reason}
          onChange={(e) => setField('reason', e.target.value)}
          className={fieldClass(!!errors.reason, 'bg-white')}
        >
          <option value="" disabled>
            Selecciona un motivo
          </option>
          {PQRSF_REASON_OPTIONS.map((reason) => (
            <option key={reason} value={reason}>
              {reason}
            </option>
          ))}
        </select>
        <FieldError message={errors.reason} />
      </label>

      <label>
        <RequiredLabel>Asunto</RequiredLabel>
        <input
          type="text"
          value={form.subject}
          onChange={(e) => setField('subject', e.target.value)}
          placeholder="Resume tu caso en una frase"
          className={fieldClass(!!errors.subject)}
        />
        <FieldError message={errors.subject} />
      </label>

      <label>
        <RequiredLabel>Detalles</RequiredLabel>
        <textarea
          value={form.details}
          onChange={(e) => setField('details', e.target.value)}
          rows={6}
          placeholder="Cuéntanos con el mayor detalle posible qué ocurrió y cómo podemos ayudarte."
          className={fieldClass(!!errors.details, 'min-h-40 resize-y leading-relaxed')}
        />
        <FieldError message={errors.details} />
      </label>

      <div className="flex flex-col gap-3 border-t border-gray-100 pt-4 dark:border-gray-800">
        <label className="flex cursor-pointer items-start gap-3 text-sm">
          <input
            type="checkbox"
            checked={form.acceptedTerms}
            onChange={(e) => setField('acceptedTerms', e.target.checked)}
            className="mt-0.5 accent-black dark:accent-white"
          />
          <span>
            Acepto los{' '}
            {/* Página de Términos y Condiciones aún no existe: se muestra
                destacado sin enlace. El tratamiento de datos SÍ enlaza al
                documento vigente de Madcarmo (/politicas#tratamiento-datos). */}
            <span
              className="font-semibold text-black underline decoration-dotted dark:text-white"
              title="Próximamente"
            >
              Términos y Condiciones
            </span>{' '}
            y autorizo el{' '}
            <Link
              href="/politicas#tratamiento-datos"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold underline hover:text-black dark:hover:text-white"
            >
              tratamiento de mis datos personales
            </Link>
            .
          </span>
        </label>
        <FieldError message={errors.acceptedTerms} />

        <label className="flex cursor-pointer items-start gap-3 text-sm">
          <input
            type="checkbox"
            checked={form.newsletterOptIn}
            onChange={(e) => setField('newsletterOptIn', e.target.checked)}
            className="mt-0.5 accent-black dark:accent-white"
          />
          <span>
            Acepto recibir información sobre novedades, ofertas, descuentos, promociones, eventos y
            mucho más.
          </span>
        </label>
      </div>

      <button
        type="submit"
        disabled={isPending}
        className="mx-auto mt-2 rounded-full bg-black px-10 py-3 text-sm font-medium tracking-wide text-white transition hover:bg-gray-800 disabled:opacity-50 dark:bg-white dark:text-black dark:hover:bg-gray-200"
      >
        {isPending ? 'ENVIANDO…' : 'ENVIAR'}
      </button>
    </form>
  )
}
