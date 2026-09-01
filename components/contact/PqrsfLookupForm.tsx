'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { stashPqrsfLookupDoc } from '@/lib/pqrsf/pqrsf_lookup_storage'

// Formulario de "Consulta el estado de tu PQRSF" en /contacto (contenido
// centrado). Una consulta exitosa NO muestra el resultado acá: navega a una
// página independiente, /contacto/pqrsf/[radicado] (FASE 4). El número de
// identificación (dato personal) no viaja en la URL — se guarda en
// sessionStorage (ver pqrsf_lookup_storage) y la página de destino vuelve a
// validar la pareja en el servidor. Una URL directa a esa página no muestra
// nada sin esa validación.
export default function PqrsfLookupForm() {
  const router = useRouter()
  const [documentNumber, setDocumentNumber] = useState('')
  const [radicado, setRadicado] = useState('')
  const [error, setError] = useState('')

  function handleSubmit(e: FormEvent) {
    e.preventDefault()

    const doc = documentNumber.trim()
    const rad = radicado.trim().toUpperCase()

    if (!doc) {
      setError('Ingresa tu número de identificación.')
      return
    }
    if (!rad) {
      setError('Ingresa tu número de radicado.')
      return
    }

    setError('')
    stashPqrsfLookupDoc(rad, doc)
    router.push(`/contacto/pqrsf/${encodeURIComponent(rad)}`)
  }

  const inputClass =
    'w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 dark:placeholder-gray-500 rounded-lg px-4 py-3 text-sm text-center outline-none focus:ring-2 focus:ring-black dark:focus:ring-gray-400'

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col items-center gap-3">
      <label className="flex w-full flex-col items-center gap-1.5">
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

      <label className="flex w-full flex-col items-center gap-1.5">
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
        className="mt-1 rounded-full bg-black px-8 py-3 text-sm font-medium tracking-wide text-white transition hover:bg-gray-800 dark:bg-white dark:text-black dark:hover:bg-gray-200"
      >
        CONSULTAR
      </button>

      {error && (
        <p className="w-full rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-400">
          {error}
        </p>
      )}
    </form>
  )
}
