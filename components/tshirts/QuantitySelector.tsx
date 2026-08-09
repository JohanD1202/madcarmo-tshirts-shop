'use client'

import { useState } from 'react'

const STEP_MAX = 10
const ABSOLUTE_MAX = 999

type QuantitySelectorProps = {
  value: number
  onChange: (value: number) => void
}

function clamp(value: number) {
  if (Number.isNaN(value)) return 1
  return Math.min(Math.max(Math.trunc(value), 1), ABSOLUTE_MAX)
}

export default function QuantitySelector({ value, onChange }: QuantitySelectorProps) {
  const [isEditing, setIsEditing] = useState(false)

  return (
    <div className="inline-flex items-center border border-gray-300 dark:border-gray-700 rounded-full overflow-hidden">
      <button
        type="button"
        onClick={() => onChange(clamp(value - 1))}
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
          max={ABSOLUTE_MAX}
          value={value}
          onChange={(e) => onChange(clamp(Number(e.target.value)))}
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
        onClick={() => onChange(clamp(value + 1))}
        disabled={value >= ABSOLUTE_MAX}
        className="w-10 h-10 flex items-center justify-center text-lg hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-30 disabled:hover:bg-transparent transition"
      >
        +
      </button>
    </div>
  )
}
