'use client'

import { useState, type FormEvent } from 'react'
import {
  ORDER_REFERENCE_PATTERN,
  ORDER_REFERENCE_EMPTY_ERROR,
  ORDER_REFERENCE_INVALID_FORMAT_ERROR,
  CUSTOMER_DOCUMENT_EMPTY_ERROR,
} from '@/lib/constants/order_reference'
import { trackOrderAction } from '@/lib/actions/order_tracking_actions'
import type { PublicOrderDetail } from '@/types/database'
import OrderTrackingResult from './OrderTrackingResult'

export default function RastrearPedidoForm() {
  const [reference, setReference] = useState('')
  const [customerDocument, setCustomerDocument] = useState('')
  const [error, setError] = useState('')
  const [order, setOrder] = useState<PublicOrderDetail | null>(null)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()

    const refValue = reference.trim()
    const documentValue = customerDocument.trim()

    if (!refValue) {
      setOrder(null)
      setError(ORDER_REFERENCE_EMPTY_ERROR)
      return
    }

    if (!ORDER_REFERENCE_PATTERN.test(refValue)) {
      setOrder(null)
      setError(ORDER_REFERENCE_INVALID_FORMAT_ERROR)
      return
    }

    if (!documentValue) {
      setOrder(null)
      setError(CUSTOMER_DOCUMENT_EMPTY_ERROR)
      return
    }

    setError('')
    setOrder(null)
    setLoading(true)

    // Server Action, no navegación por URL: la cédula es un dato personal
    // y no debe terminar en un query param (ver trackOrderAction).
    const result = await trackOrderAction(refValue, documentValue)

    setLoading(false)

    if ('error' in result) {
      setError(result.error)
      return
    }

    setOrder(result.order)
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
          className="flex-1 border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 dark:placeholder-gray-500 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black dark:focus:ring-gray-400"
        />
        <input
          type="text"
          value={customerDocument}
          onChange={(e) => {
            setCustomerDocument(e.target.value)
            if (error) setError('')
          }}
          placeholder="Cédula del comprador"
          className="flex-1 border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 dark:placeholder-gray-500 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black dark:focus:ring-gray-400"
        />
        <button
          type="submit"
          disabled={loading}
          className="bg-black text-white px-6 py-3 rounded-lg hover:bg-gray-800 transition whitespace-nowrap disabled:opacity-50"
        >
          {loading ? 'Consultando...' : 'Consultar pedido'}
        </button>
      </form>

      {error && (
        <p className="text-red-500 dark:text-red-400 text-sm mt-3 bg-red-50 dark:bg-red-950/40 p-3 rounded-lg">{error}</p>
      )}

      {order && (
        <div className="mt-10">
          <OrderTrackingResult order={order} />
        </div>
      )}
    </>
  )
}
