'use client'

import { useId, useState, useTransition } from 'react'
import { CheckCircle2 } from 'lucide-react'
import {
  PURCHASE_MOTIVATION_OPTIONS,
  SEARCH_RESULT_OPTIONS,
  NPS_VALUES,
  IMPROVEMENT_MESSAGE_MAX_LENGTH,
  validateSurveyInput,
  type SurveyFieldErrors,
} from '@/lib/surveys/survey_constants'
import { submitSatisfactionSurveyAction } from '@/lib/actions/survey_actions'

// Formulario de la encuesta NPS. Mismo patrón que NewsletterSubscribeForm /
// ContactForm (useState + useTransition + llamada manual a la Server Action,
// el proyecto no usa useActionState): validación visual inmediata, pero la
// autoritativa es la del servidor (survey_actions -> validateSurveyInput ->
// RPC). Un único formulario, reutilizado por el modal en todo el sitio.
export default function SurveyForm() {
  const fieldId = useId()
  const [isSending, startSending] = useTransition()

  const [motivations, setMotivations] = useState<string[]>([])
  const [searchResult, setSearchResult] = useState<string>('')
  const [npsScore, setNpsScore] = useState<number | null>(null)
  const [message, setMessage] = useState('')

  const [fieldErrors, setFieldErrors] = useState<SurveyFieldErrors>({})
  const [formError, setFormError] = useState<string | undefined>()
  const [done, setDone] = useState(false)

  function toggleMotivation(value: string, checked: boolean) {
    setFieldErrors((prev) => ({ ...prev, purchaseMotivations: undefined }))
    setMotivations((prev) => (checked ? [...prev, value] : prev.filter((v) => v !== value)))
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (isSending) return

    // Validación cliente (misma función pura que usa el servidor).
    const validation = validateSurveyInput({
      npsScore,
      purchaseMotivations: motivations,
      searchResult: searchResult || null,
      improvementMessage: message || null,
    })
    if (!validation.ok) {
      setFieldErrors(validation.fieldErrors)
      setFormError('Revisa las respuestas marcadas e inténtalo de nuevo.')
      return
    }

    setFieldErrors({})
    setFormError(undefined)

    startSending(async () => {
      const formData = new FormData()
      formData.set('npsScore', String(validation.value.npsScore))
      for (const motivation of validation.value.purchaseMotivations) {
        formData.append('purchaseMotivations', motivation)
      }
      formData.set('searchResult', validation.value.searchResult)
      if (validation.value.improvementMessage) {
        formData.set('improvementMessage', validation.value.improvementMessage)
      }

      const result = await submitSatisfactionSurveyAction({}, formData)

      if (result.success) {
        setDone(true)
        return
      }
      if (result.fieldErrors) setFieldErrors(result.fieldErrors)
      setFormError(result.error ?? 'No pudimos registrar tu respuesta. Inténtalo de nuevo.')
    })
  }

  if (done) {
    return (
      <div role="status" className="flex flex-col items-center gap-2 py-6 text-center">
        <CheckCircle2 size={40} className="text-green-600 dark:text-green-500" strokeWidth={1.5} />
        <p className="text-lg font-semibold text-black dark:text-white" style={{ fontFamily: 'Fredoka' }}>
          ¡Gracias por tu opinión!
        </p>
        <p className="text-sm text-gray-600 dark:text-gray-400">
          Tu respuesta nos ayuda a mejorar la experiencia en Madcarmo.
        </p>
      </div>
    )
  }

  const errorText = 'mt-1 text-xs text-red-600 dark:text-red-400'
  const legend = 'text-sm font-medium text-black dark:text-white'

  // Chip seleccionable: las opciones se distribuyen en fila (flex-wrap) y
  // saltan de línea solas cuando no caben. El estado activo se comunica por
  // relleno + borde (no solo por color). El <input> real va oculto pero
  // sigue en el orden de tabulación y operable por teclado; el <label> lo
  // envuelve, así que clic/tap y foco funcionan igual.
  const chipClass = (selected: boolean) =>
    `inline-flex cursor-pointer select-none items-center rounded-full border px-3 py-1.5 text-sm transition ${
      selected
        ? 'border-black bg-black text-white dark:border-white dark:bg-white dark:text-black'
        : 'border-gray-300 text-gray-700 hover:border-gray-500 dark:border-gray-700 dark:text-gray-300 dark:hover:border-gray-500'
    }`

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-6">
      {formError && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {formError}
        </p>
      )}

      {/* Pregunta 1 — selección múltiple */}
      <fieldset>
        <legend className={legend}>¿Qué te motivaría a comprar?</legend>
        <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">Puedes elegir varias opciones.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {PURCHASE_MOTIVATION_OPTIONS.map((option) => {
            const id = `${fieldId}-mot-${option.value}`
            const selected = motivations.includes(option.value)
            return (
              <label key={option.value} htmlFor={id} className={chipClass(selected)}>
                <input
                  id={id}
                  type="checkbox"
                  name="purchaseMotivations"
                  value={option.value}
                  checked={selected}
                  onChange={(event) => toggleMotivation(option.value, event.target.checked)}
                  className="sr-only"
                />
                {option.label}
              </label>
            )
          })}
        </div>
        {fieldErrors.purchaseMotivations && (
          <p className={errorText}>{fieldErrors.purchaseMotivations}</p>
        )}
      </fieldset>

      {/* Pregunta 2 — una sola opción */}
      <fieldset>
        <legend className={legend}>¿Encontraste lo que buscabas?</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {SEARCH_RESULT_OPTIONS.map((option) => {
            const id = `${fieldId}-search-${option.value}`
            const selected = searchResult === option.value
            return (
              <label key={option.value} htmlFor={id} className={chipClass(selected)}>
                <input
                  id={id}
                  type="radio"
                  name="searchResult"
                  value={option.value}
                  checked={selected}
                  onChange={() => {
                    setSearchResult(option.value)
                    setFieldErrors((prev) => ({ ...prev, searchResult: undefined }))
                  }}
                  className="sr-only"
                />
                {option.label}
              </label>
            )
          })}
        </div>
        {fieldErrors.searchResult && <p className={errorText}>{fieldErrors.searchResult}</p>}
      </fieldset>

      {/* Pregunta 3 — NPS 0..10 (obligatorio) */}
      <fieldset>
        <legend className={legend}>
          Del 0 al 10, ¿qué tan probable es que recomiendes nuestra marca?
        </legend>
        {/* Fila con flex-wrap: en desktop las 11 casillas caben en una sola
            línea; en móvil saltan de línea solas, sin desbordar el modal. */}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {NPS_VALUES.map((value) => {
            const id = `${fieldId}-nps-${value}`
            const selected = npsScore === value
            return (
              <label
                key={value}
                htmlFor={id}
                className={`flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border text-sm tabular-nums transition sm:h-10 sm:w-10 ${
                  selected
                    ? 'border-black bg-black text-white dark:border-white dark:bg-white dark:text-black'
                    : 'border-gray-300 text-gray-700 hover:border-gray-500 dark:border-gray-700 dark:text-gray-300 dark:hover:border-gray-500'
                }`}
              >
                <input
                  id={id}
                  type="radio"
                  name="npsScore"
                  value={value}
                  checked={selected}
                  onChange={() => {
                    setNpsScore(value)
                    setFieldErrors((prev) => ({ ...prev, npsScore: undefined }))
                  }}
                  className="sr-only"
                />
                {value}
              </label>
            )
          })}
        </div>
        <div className="mt-1 flex justify-between text-[11px] text-gray-500 dark:text-gray-400">
          <span>Nada probable</span>
          <span>Muy probable</span>
        </div>
        {fieldErrors.npsScore && <p className={errorText}>{fieldErrors.npsScore}</p>}
      </fieldset>

      {/* Pregunta 4 — comentario opcional */}
      <div>
        <label
          htmlFor={`${fieldId}-message`}
          className={legend}
        >
          ¿Qué podríamos hacer para mejorar tu experiencia?
        </label>
        <textarea
          id={`${fieldId}-message`}
          name="improvementMessage"
          rows={3}
          maxLength={IMPROVEMENT_MESSAGE_MAX_LENGTH}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          placeholder="Mensaje"
          className="mt-2 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-black outline-none focus:ring-2 focus:ring-black dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 dark:focus:ring-gray-500"
        />
      </div>

      <button
        type="submit"
        disabled={isSending}
        className="rounded-full bg-black px-6 py-3 text-sm font-medium text-white transition hover:bg-gray-800 disabled:opacity-50 dark:bg-white dark:text-black dark:hover:bg-gray-200"
      >
        {isSending ? 'Enviando...' : 'Enviar encuesta'}
      </button>
    </form>
  )
}
