'use client'

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Loader2 } from 'lucide-react'
import { lookupPqrsfAction } from '@/lib/actions/pqrsf_actions'
import { readPqrsfLookupDoc } from '@/lib/pqrsf/pqrsf_lookup_storage'
import type { PublicPqrsfLookup } from '@/types/database'
import PqrsfLookupResult from './PqrsfLookupResult'

type Phase = 'need-doc' | 'loading' | 'found' | 'not-found'

const NOT_FOUND_MESSAGE =
  'No encontramos una PQRSF con los datos proporcionados. Verifica tu número de identificación y número de radicado.'

// Cliente de la página independiente de consulta (FASE 4 / FASE 18). Todos los
// efectos (auto-consulta al montar, navegación) ocurren en useEffect o en
// handlers de eventos — nunca durante el render (FASE 15). El servidor sigue
// siendo la fuente de verdad: cada consulta pasa por lookupPqrsfAction, que
// valida la pareja identificación + radicado (FASE 16).
export default function PqrsfLookupDetail({ radicado }: { radicado: string }) {
  const [phase, setPhase] = useState<Phase>('need-doc')
  const [documentNumber, setDocumentNumber] = useState('')
  const [pqrsf, setPqrsf] = useState<PublicPqrsfLookup | null>(null)
  const [error, setError] = useState('')
  const autoRan = useRef(false)

  const runLookup = useCallback(
    async (doc: string) => {
      const trimmed = doc.trim()
      if (!trimmed) {
        setError('Ingresa tu número de identificación.')
        setPhase('need-doc')
        return
      }
      setError('')
      setPhase('loading')
      const result = await lookupPqrsfAction(trimmed, radicado)
      if ('pqrsf' in result) {
        setPqrsf(result.pqrsf)
        setPhase('found')
      } else {
        setPqrsf(null)
        setPhase('not-found')
      }
    },
    [radicado]
  )

  // Al montar: si venimos del formulario de /contacto, el número de
  // identificación quedó en sessionStorage — se auto-consulta una sola vez.
  // Si no (URL directa), se queda en 'need-doc' pidiendo el dato. El trabajo
  // (leer el dato, marcar 'loading', llamar la Server Action) se difiere a un
  // microtask: nada de setState síncrono dentro del efecto (FASE 15).
  useEffect(() => {
    if (autoRan.current) return
    autoRan.current = true
    let cancelled = false
    queueMicrotask(() => {
      if (cancelled) return
      const stashed = readPqrsfLookupDoc(radicado)
      if (!stashed) return
      setDocumentNumber(stashed)
      void runLookup(stashed)
    })
    return () => {
      cancelled = true
    }
  }, [radicado, runLookup])

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    void runLookup(documentNumber)
  }

  if (phase === 'loading') {
    return (
      <p className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
        <Loader2 size={16} className="animate-spin" />
        Consultando…
      </p>
    )
  }

  if (phase === 'found' && pqrsf) {
    return <PqrsfLookupResult pqrsf={pqrsf} />
  }

  // 'need-doc' y 'not-found' comparten el formulario de identificación.
  return (
    <div className="flex flex-col gap-4">
      {phase === 'not-found' && (
        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-400">
          {NOT_FOUND_MESSAGE}
        </p>
      )}

      <p className="text-sm text-gray-600 dark:text-gray-400">
        Consulta el estado del radicado <span className="font-medium">{radicado}</span>. Para
        continuar, confirma tu número de identificación.
      </p>

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-3 sm:flex-row">
        <input
          type="text"
          inputMode="numeric"
          value={documentNumber}
          onChange={(e) => {
            setDocumentNumber(e.target.value)
            if (error) setError('')
          }}
          placeholder="Número de identificación"
          className="flex-1 rounded-lg border px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-black dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 dark:placeholder-gray-500 dark:focus:ring-gray-400"
        />
        <button
          type="submit"
          className="rounded-full bg-black px-8 py-3 text-sm font-medium tracking-wide text-white transition hover:bg-gray-800 dark:bg-white dark:text-black dark:hover:bg-gray-200"
        >
          CONSULTAR
        </button>
      </form>

      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
    </div>
  )
}
