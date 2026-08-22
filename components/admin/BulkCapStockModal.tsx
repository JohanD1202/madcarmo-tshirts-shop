'use client'

import { useState } from 'react'
import Modal from './Modal'
import { parseVariantStockInput, INVALID_STOCK_ERROR } from '@/lib/stock/variant_stock_input'

type BulkCapStockModalProps = {
  initialValue: string
  hasOverride: boolean
  onCancel: () => void
  onSave: (stock: string) => void
  onClear: () => void
}

// Modal de override individual de inventario para una tarjeta de Carga/
// Edición Masiva de gorras — mismo patrón exacto que BulkTshirtPriceModal
// (única variante por gorra, un solo número, sin grid de tallas). Guardar
// aquí solo afecta a ESTA gorra — el inventario global no se toca.
export default function BulkCapStockModal({ initialValue, hasOverride, onCancel, onSave, onClear }: BulkCapStockModalProps) {
  const [stock, setStock] = useState(initialValue)
  const [error, setError] = useState('')

  function handleSave() {
    if (parseVariantStockInput(stock) === null) return setError(INVALID_STOCK_ERROR)
    onSave(stock)
  }

  return (
    <Modal
      open
      title="Inventario individual"
      onClose={onCancel}
      footer={
        <>
          {hasOverride && (
            <button
              type="button"
              onClick={onClear}
              className="mr-auto px-4 py-2 rounded-lg text-sm text-gray-500 hover:text-black dark:text-gray-400 dark:hover:text-gray-100 transition"
            >
              Usar inventario global
            </button>
          )}
          <button type="button" onClick={onCancel} className="px-4 py-2 rounded-lg text-sm border dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 transition">
            Cancelar
          </button>
          <button type="button" onClick={handleSave} className="px-4 py-2 rounded-lg text-sm text-white bg-black hover:bg-gray-800 transition">
            Guardar
          </button>
        </>
      }
    >
      {error && <p className="text-sm text-red-600 dark:text-red-400 mb-3">{error}</p>}
      <label className="block text-sm font-medium mb-2">Inventario</label>
      <input
        type="text"
        inputMode="numeric"
        value={stock}
        onChange={(e) => setStock(e.target.value)}
        placeholder="Ej: 10"
        className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm"
      />
    </Modal>
  )
}
