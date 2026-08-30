'use client'

import { useState, type FormEvent } from 'react'
import { lookupPqrsfAction } from '@/lib/actions/pqrsf_actions'
import type { PublicPqrsfLookup } from '@/types/database'
import PqrsfLookupResult from './PqrsfLookupResult'

// Consulta pública del estado de una PQRSF (FASE 9 / FASE 18) — NO requiere
// iniciar sesión. Mismo patrón que RastrearPedidoForm: Server Action (no
// navegación por URL — el número de identificación es un dato personal y no
// debe terminar en un query param), y se renderiza el resultado sin navegar.
// La combinación identificación + radicado se valida en el servidor
// (lookupPqrsfAction -> RPC get_pqrsf_status): nunca se consulta la tabla
// desde el navegador y nunca se distingue "no existe" de "es de otra persona".
export default function PqrsfLookupForm() {
  const [documentNumber, setDocumentNumber] = useState('')
  const [radicado, setRadicado] = useState('')
  const [error, setError] = useState('')
  const [pqrsf, setPqrsf] = useState<PublicPqrsfLookup | null>(null)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()

    const doc = documentNumber.trim()
    const rad = radicado.trim()

    if (!doc) {
      setPqrsf(null)
      setError('Ingresa tu número de identificación.')
      return
    }
    if (!rad) {
      setPqrsf(null)
      setError('Ingresa tu número de radicado.')
      return
    }

    setError('')
    setPqrsf(null)
    setLoading(true)

    const result = await lookupPqrsfAction(doc, rad)

    setLoading(false)

    if ('error' in result) {
      setError(result.error)
      return
    }

    setPqrsf(result.pqrsf)
  }

  const inputClass =
    'w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 dark:placeholder-gray-500 rounded-lg px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-black dark:focus:ring-gray-400'

  return (
    <>
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-3">
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Número de identificación</span>
          <input
            type="text"
            inputMode="numeric"
            value={documentNumber}
            onChange={(e) => {
              setDocumentNumber(e.target.value)
              if (error) setError('')
            }}
            placeholder="Ej: 1020304050"
            className={inputClass}
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Número de Radicado</span>
          <input
            type="text"
            value={radicado}
            onChange={(e) => {
              setRadicado(e.target.value)
              if (error) setError('')
            }}
            placeholder="Ej: PQRSF-MDC-0001"
            className={inputClass}
          />
        </label>

        <button
          type="submit"
          disabled={loading}
          className="mt-1 rounded-full bg-black px-8 py-3 text-sm font-medium tracking-wide text-white transition hover:bg-gray-800 disabled:opacity-50 dark:bg-white dark:text-black dark:hover:bg-gray-200"
        >
          {loading ? 'CONSULTANDO…' : 'CONSULTAR'}
        </button>
      </form>

      {error && (
        <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-400">
          {error}
        </p>
      )}

      {pqrsf && (
        <div className="mt-6">
          <PqrsfLookupResult pqrsf={pqrsf} />
        </div>
      )}
    </>
  )
}
