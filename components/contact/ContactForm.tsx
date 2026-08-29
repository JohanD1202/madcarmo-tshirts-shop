'use client'

import { useState } from 'react'
import {
  CONTACT_DOCUMENT_TYPE_OPTIONS,
  CONTACT_CASE_TYPE_OPTIONS,
  CONTACT_REASON_OPTIONS,
} from '@/lib/contact/contact_constants'

// Formulario de Contacto / PQRSDF — FASE UI.
//
// El botón ENVIAR todavía NO hace nada: no envía datos, no crea registros,
// no manda correos ni WhatsApp, no toca Supabase ni el Panel Admin. Esta
// fase solo construye la interfaz y deja el estado listo para conectar
// después el flujo:
//
//   Cliente → Formulario CONTACTO → Validación → Supabase → PQRSDF →
//   Panel Admin → Número de radicado → Notificación al cliente
//
// Cuando se implemente el envío:
//   - `form` ya tiene la forma del payload (un campo por dato).
//   - `acceptedTerms` pasará a ser obligatorio antes de enviar.
//   - `newsletterOptIn`, si está marcado, disparará la suscripción
//     reutilizando la infraestructura existente
//     (requestNewsletterSubscriptionAction / MailerLite) — nunca una
//     lógica de suscripción paralela.

type ContactFormState = {
  fullName: string
  documentType: string
  documentNumber: string
  email: string
  phone: string
  caseType: string
  reason: string
  subject: string
  details: string
  acceptedTerms: boolean
  newsletterOptIn: boolean
}

const INITIAL_STATE: ContactFormState = {
  fullName: '',
  documentType: '',
  documentNumber: '',
  email: '',
  phone: '',
  // Único valor disponible por ahora; el <select> queda listo para más.
  caseType: CONTACT_CASE_TYPE_OPTIONS[0]?.value ?? '',
  reason: '',
  subject: '',
  details: '',
  acceptedTerms: false,
  newsletterOptIn: false,
}

// Clases compartidas con el resto de formularios del sitio (mismas que
// components/checkout/BuyerInfoForm) para no introducir un estilo nuevo.
const FIELD_CLASSES =
  'w-full border border-gray-300 dark:border-gray-700 rounded-lg px-4 py-3 text-sm outline-none ' +
  'focus:ring-2 focus:ring-black dark:focus:ring-gray-500 dark:bg-gray-900 dark:text-gray-100'

const LABEL_CLASSES = 'block text-sm font-medium mb-2'

function Label({ children }: { children: React.ReactNode }) {
  return (
    <span className={LABEL_CLASSES}>
      {children} <span className="text-red-600 dark:text-red-400">*</span>
    </span>
  )
}

export default function ContactForm() {
  const [form, setForm] = useState<ContactFormState>(INITIAL_STATE)

  function setField<K extends keyof ContactFormState>(field: K, value: ContactFormState[K]) {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  return (
    // No hay onSubmit: en esta fase el formulario no se envía. El botón es
    // type="button" sin handler.
    <form className="flex flex-col gap-5 text-left">
      <label>
        <Label>Nombre Completo</Label>
        <input
          type="text"
          value={form.fullName}
          onChange={(e) => setField('fullName', e.target.value)}
          autoComplete="name"
          placeholder="Ej: Juan David Pérez Gómez"
          className={FIELD_CLASSES}
        />
      </label>

      <label>
        <Label>Tipo de Documento</Label>
        <select
          value={form.documentType}
          onChange={(e) => setField('documentType', e.target.value)}
          className={`${FIELD_CLASSES} bg-white`}
        >
          <option value="" disabled>
            Selecciona un tipo
          </option>
          {CONTACT_DOCUMENT_TYPE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>

      <label>
        <Label>Número de Documento</Label>
        <input
          type="text"
          inputMode="numeric"
          value={form.documentNumber}
          onChange={(e) => setField('documentNumber', e.target.value)}
          placeholder="Ej: 1020304050"
          className={FIELD_CLASSES}
        />
      </label>

      <label>
        <Label>Correo electrónico</Label>
        <input
          type="email"
          value={form.email}
          onChange={(e) => setField('email', e.target.value)}
          autoComplete="email"
          placeholder="tucorreo@ejemplo.com"
          className={FIELD_CLASSES}
        />
      </label>

      <label>
        <Label>Teléfono</Label>
        <input
          type="tel"
          value={form.phone}
          onChange={(e) => setField('phone', e.target.value)}
          autoComplete="tel"
          placeholder="Ej: 3001234567"
          className={FIELD_CLASSES}
        />
      </label>

      <label>
        <Label>Tipo de Caso</Label>
        <select
          value={form.caseType}
          onChange={(e) => setField('caseType', e.target.value)}
          className={`${FIELD_CLASSES} bg-white`}
        >
          {CONTACT_CASE_TYPE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>

      <label>
        <Label>Motivo</Label>
        <select
          value={form.reason}
          onChange={(e) => setField('reason', e.target.value)}
          className={`${FIELD_CLASSES} bg-white`}
        >
          <option value="" disabled>
            Selecciona un motivo
          </option>
          {CONTACT_REASON_OPTIONS.map((reason) => (
            <option key={reason} value={reason}>
              {reason}
            </option>
          ))}
        </select>
      </label>

      <label>
        <Label>Asunto</Label>
        <input
          type="text"
          value={form.subject}
          onChange={(e) => setField('subject', e.target.value)}
          placeholder="Resume tu caso en una frase"
          className={FIELD_CLASSES}
        />
      </label>

      <label>
        <Label>Detalles</Label>
        <textarea
          value={form.details}
          onChange={(e) => setField('details', e.target.value)}
          rows={6}
          placeholder="Cuéntanos con el mayor detalle posible qué ocurrió y cómo podemos ayudarte."
          className={`${FIELD_CLASSES} min-h-40 resize-y leading-relaxed`}
        />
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
            {/* La página de Términos y Condiciones todavía no existe: se
                muestra destacada pero SIN enlace para no dejar un 404.
                Cuando exista, reemplazar este <span> por un <Link>. */}
            <span className="font-semibold text-black underline decoration-dotted dark:text-white" title="Próximamente">
              Términos y Condiciones
            </span>{' '}
            y autorizo el <strong>tratamiento de mis datos personales</strong>.
          </span>
        </label>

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

      {/* No hace nada en esta fase (ver comentario superior). Sin onClick,
          sin type="submit". */}
      <button
        type="button"
        className="mx-auto mt-2 rounded-full bg-black px-10 py-3 text-sm font-medium tracking-wide text-white transition hover:bg-gray-800 dark:bg-white dark:text-black dark:hover:bg-gray-200"
      >
        ENVIAR
      </button>
    </form>
  )
}
