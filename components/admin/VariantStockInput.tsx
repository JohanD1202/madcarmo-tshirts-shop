'use client'

import { parseVariantStockInput, INVALID_STOCK_ERROR } from '@/lib/stock/variant_stock_input'

export const STOCK_FIELD_LABEL_CLASS = 'block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1'
export const STOCK_FIELD_INPUT_CLASS =
  'w-full border dark:border-gray-700 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black dark:bg-gray-900 dark:text-gray-100 dark:focus:ring-gray-400'

type VariantStockInputProps = {
  label: string
  value: string
  placeholder: string
  onChange: (value: string) => void
}

// Un único input de inventario (talla + valor + validación) — extraído de
// lo que antes era el cuerpo por-talla de VariantStockGrid
// (ProductStockAdjustModal.tsx) para que ComboStockModal.tsx pueda mostrar
// exactamente el mismo input, campo por campo, agrupado por camiseta/gorra
// del Combo en vez de por color — mismo componente, mismo
// parseVariantStockInput/INVALID_STOCK_ERROR (lib/stock/variant_stock_input.ts),
// sin reimplementar la validación en un segundo lugar.
export default function VariantStockInput({ label, value, placeholder, onChange }: VariantStockInputProps) {
  const invalid = value !== '' && parseVariantStockInput(value) === null

  return (
    <div>
      <label className={STOCK_FIELD_LABEL_CLASS}>{label}</label>
      <input
        type="text"
        inputMode="numeric"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={STOCK_FIELD_INPUT_CLASS}
      />
      {invalid && <p className="text-xs text-red-600 dark:text-red-400 mt-1">{INVALID_STOCK_ERROR}</p>}
    </div>
  )
}
