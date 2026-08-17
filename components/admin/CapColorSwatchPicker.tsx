'use client'

import { APPAREL_COLOR_PALETTE } from '@/lib/constants/color_palette'
import { formatColorName } from '@/lib/utils/format_color_name'

type CapColorSwatchPickerProps = {
  color: string
  colorHex: string
  onChange: (value: { color: string; colorHex: string }) => void
}

// Selector de color de gorra: grid de swatches + nombre comercial editable —
// mismo patrón que la sección "Color" de CapForm.tsx (CRUD individual, sin
// tocar), extraído acá para reutilizarlo sin duplicar en los 3 lugares de
// Carga/Edición Masiva que también necesitan elegir un color
// (BulkCapCategoryModal, BulkCapGlobalConfigForm, BulkCapEditGlobalConfigForm).
// A diferencia de CapForm (colorHex: string | null), acá se usa '' como
// "todavía sin color elegido" para no cargar null por toda la cadena de
// overrides/config de Carga y Edición Masiva.
export default function CapColorSwatchPicker({ color, colorHex, onChange }: CapColorSwatchPickerProps) {
  function handlePick(swatch: { name: string; hex: string }) {
    // Solo resincroniza el nombre cuando cambia el swatch elegido — igual
    // criterio que CapForm (no pisa un nombre ya editado a mano si se
    // reclickea el mismo color).
    onChange({ color: swatch.hex !== colorHex ? swatch.name : color, colorHex: swatch.hex })
  }

  return (
    <div>
      <div className="grid grid-cols-8 sm:grid-cols-11 gap-2 mb-3">
        {APPAREL_COLOR_PALETTE.map((swatch) => (
          <button
            key={swatch.hex}
            type="button"
            title={swatch.name}
            onClick={() => handlePick(swatch)}
            className={`w-8 h-8 rounded-full border-2 transition ${
              colorHex === swatch.hex ? 'border-black dark:border-gray-100 scale-110' : 'border-gray-200 dark:border-gray-700'
            }`}
            style={{ backgroundColor: swatch.hex }}
          />
        ))}
      </div>
      <input
        type="text"
        value={color}
        onChange={(e) => onChange({ color: e.target.value, colorHex })}
        onBlur={() => onChange({ color: color.trim() ? formatColorName(color) : color, colorHex })}
        placeholder="Nombre comercial, ej: Verde militar"
        className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-black text-sm"
      />
    </div>
  )
}
