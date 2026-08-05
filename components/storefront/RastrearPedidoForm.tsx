'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import {
  ORDER_REFERENCE_PATTERN,
  ORDER_REFERENCE_EMPTY_ERROR,
  ORDER_REFERENCE_INVALID_FORMAT_ERROR,
} from '@/lib/constants/order_reference'

export default function RastrearPedidoForm({ initialReference = '' }: { initialReference?: string }) {
  const router = useRouter()
  const [reference, setReference] = useState(initialReference)
  const [error, setError] = useState('')

  function handleSubmit(e: FormEvent) {
    e.preventDefault()

    const value = reference.trim()

    if (!value) {
      setError(ORDER_REFERENCE_EMPTY_ERROR)
      return
    }

    if (!ORDER_REFERENCE_PATTERN.test(value)) {
      setError(ORDER_REFERENCE_INVALID_FORMAT_ERROR)
      return
    }

    setError('')
    router.push(`/rastrear-pedido?ref=${encodeURIComponent(value)}`)
  }

  return (
    <>
      <form onSubmit={handleSubmit} noValidate className="flex flex-col sm:flex-row gap-3">
        <input
          type="text"
          value={reference}
          onChange={(e) => {
            setReference(e.target.value)
            if (error) setError('')
          }}
          placeholder="Ingresa tu número de pedido"
          className="flex-1 border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black"
        />
        <button
          type="submit"
          className="bg-black text-white px-6 py-3 rounded-lg hover:bg-gray-800 transition whitespace-nowrap"
        >
          Consultar pedido
        </button>
      </form>

      {error && (
        <p className="text-red-500 text-sm mt-3 bg-red-50 p-3 rounded-lg">{error}</p>
      )}
    </>
  )
}
