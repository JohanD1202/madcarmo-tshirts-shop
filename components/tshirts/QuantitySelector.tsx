'use client'

import { useState } from 'react'

const STEP_MAX = 10
const ABSOLUTE_MAX = 999

type QuantitySelectorProps = {
  value: number
  onChange: (value: number) => void
  // Fase 3: tope real de stock disponible para la variante seleccionada
  // (ver ProductPurchasePanel.tsx). Opcional y con default ABSOLUTE_MAX —
  // los llamadores que no lo pasan (ej. ProductCardQuantityControl, sin
  // noción de variante seleccionada) mantienen el comportamiento de
  // siempre, sin ningún cambio.
  max?: number
}

function clamp(value: number, max: number) {
  if (Number.isNaN(value)) return 1
  return Math.min(Math.max(Math.trunc(value), 1), max)
}

export default function QuantitySelector({ value, onChange, max = ABSOLUTE_MAX }: QuantitySelectorProps) {
  const [isEditing, setIsEditing] = useState(false)

  return (
    <div className="inline-flex items-center border border-gray-300 dark:border-gray-700 rounded-full overflow-hidden">
      <button
        type="button"
        onClick={() => onChange(clamp(value - 1, max))}
        disabled={value <= 1}
        className="w-10 h-10 flex items-center justify-center text-lg hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-30 disabled:hover:bg-transparent transition"
      >
        −
      </button>

      {isEditing ? (
        <input
          type="number"
          autoFocus
          min={1}
          max={max}
          value={value}
          onChange={(e) => onChange(clamp(Number(e.target.value), max))}
          onBlur={() => setIsEditing(false)}
          className="w-16 h-10 text-center text-sm outline-none bg-transparent dark:text-gray-100"
        />
      ) : value >= STEP_MAX ? (
        <button
          type="button"
          onClick={() => setIsEditing(true)}
          className="w-16 h-10 text-center text-sm font-medium hover:bg-gray-100 dark:hover:bg-gray-800 transition"
        >
          {value}+
        </button>
      ) : (
        <span className="w-10 h-10 flex items-center justify-center text-sm">
          {value}
        </span>
      )}

      <button
        type="button"
        onClick={() => onChange(clamp(value + 1, max))}
        disabled={value >= max}
        className="w-10 h-10 flex items-center justify-center text-lg hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-30 disabled:hover:bg-transparent transition"
      >
        +
      </button>
    </div>
  )
}
