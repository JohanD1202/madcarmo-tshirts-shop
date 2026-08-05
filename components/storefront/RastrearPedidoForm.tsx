'use client'

import { useState, type FormEvent } from 'react'

const ORDER_REFERENCE_PATTERN = /^MDC-\d+$/i

export default function RastrearPedidoForm() {
  const [reference, setReference] = useState('')
  const [error, setError] = useState('')

  function handleSubmit(e: FormEvent) {
    e.preventDefault()

    const value = reference.trim()

    if (!value) {
      setError('Debes ingresar un número de pedido.')
      return
    }

    if (!ORDER_REFERENCE_PATTERN.test(value)) {
      setError('El número de pedido no tiene un formato válido.')
      return
    }

    setError('')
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
