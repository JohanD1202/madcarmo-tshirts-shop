'use client'

import { useState } from 'react'
import Modal from './Modal'

type BulkTshirtPriceModalProps = {
  initialValue: string
  hasOverride: boolean
  onCancel: () => void
  onSave: (price: string) => void
  onClear: () => void
}

// Modal de override individual de precio para una tarjeta de Carga Masiva.
// Mismo input/validación que el campo "Precio (COP)" de TshirtForm y de
// "Configuración para todas las camisetas" (BulkGlobalConfigForm): número
// mayor a 0. Guardar aquí solo afecta a ESTA camiseta — el precio global no
// se toca (ver BulkTshirtCard, que resuelve global vs. individual al armar
// el payload final).
//
// BulkTshirtCard solo monta este componente mientras el modal está abierto
// (en vez de mantenerlo siempre montado y sincronizar `initialValue` con un
// useEffect) — así el estado local arranca limpio en cada apertura sin
// setState dentro de un efecto (evita cascading renders, ver
// react-hooks/set-state-in-effect).
export default function BulkTshirtPriceModal({ initialValue, hasOverride, onCancel, onSave, onClear }: BulkTshirtPriceModalProps) {
  const [price, setPrice] = useState(initialValue)
  const [error, setError] = useState('')

  function handleSave() {
    const priceNumber = Number(price)
    if (!price || Number.isNaN(priceNumber) || priceNumber <= 0) {
      return setError('El precio debe ser un número mayor a 0')
    }
    onSave(price)
  }

  return (
    <Modal
      open
      title="Precio individual"
      onClose={onCancel}
      footer={
        <>
          {hasOverride && (
            <button
              type="button"
              onClick={onClear}
              className="mr-auto px-4 py-2 rounded-lg text-sm text-gray-500 hover:text-black dark:text-gray-400 dark:hover:text-gray-100 transition"
            >
              Usar precio global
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
      <label className="block text-sm font-medium mb-2">Precio (COP)</label>
      <input
        type="number"
        value={price}
        onChange={(e) => setPrice(e.target.value)}
        onWheel={(e) => e.currentTarget.blur()}
        placeholder="Ej: 79900"
        className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
      />
    </Modal>
  )
}
