'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import { SIZE_ORDER } from '@/lib/constants/size_order'
import { buildColorGroups } from '@/lib/utils/tshirt_variant_groups'
import ColorPickerModal from './ColorPickerModal'

export type DraftVariant = { color: string; size: string }

type BulkVariantsPickerProps = {
  value: DraftVariant[]
  onChange: (next: DraftVariant[]) => void
}

// Selector de variantes color+talla para "Configuración para todas las
// camisetas" (Carga Masiva) — se aplica por igual a cada camiseta del lote
// al guardar (ver createTshirtsBulkAction). Misma grilla, mismos componentes
// y constantes que TshirtVariantsManager (ColorPickerModal, buildColorGroups,
// SIZE_ORDER), pero en borrador: como todavía no existe ningún tshirtId real
// en la base de datos, el array vive en memoria (onChange) en vez de llamar
// a addVariantAction/deleteVariantAction — esas mismas variantes recién se
// insertan (addTshirtVariants, un solo bulk-insert por camiseta) cuando se
// presiona "Guardar".
export default function BulkVariantsPicker({ value, onChange }: BulkVariantsPickerProps) {
  const [colorPickerOpen, setColorPickerOpen] = useState(false)

  const groups = buildColorGroups(value)

  function has(colorName: string, size: string): boolean {
    return value.some((v) => v.color.trim().toLowerCase() === colorName.trim().toLowerCase() && v.size === size)
  }

  function handleRemoveColor(colorName: string) {
    onChange(value.filter((v) => v.color.trim().toLowerCase() !== colorName.trim().toLowerCase()))
  }

  function handleToggleSize(colorName: string, size: string) {
    if (has(colorName, size)) {
      onChange(value.filter((v) => !(v.color.trim().toLowerCase() === colorName.trim().toLowerCase() && v.size === size)))
    } else {
      onChange([...value, { color: colorName, size }])
    }
  }

  // Crea de una sola vez todas las combinaciones color+talla elegidas para
  // el color nuevo — mismo patrón que TshirtVariantsManager.handleCreateCustomColor,
  // solo que acá se agregan al array en memoria en vez de llamar al servidor.
  function handleCreateCustomColor(input: { name: string; sizes: string[] }) {
    setColorPickerOpen(false)
    onChange([...value, ...input.sizes.map((size) => ({ color: input.name, size }))])
  }

  return (
    <div>
      <h3 className="font-semibold mb-4">Variantes</h3>

      {groups.length === 0 && (
        <p className="text-sm text-gray-400 mb-4">Selecciona al menos un color y una talla.</p>
      )}

      <div className="flex flex-wrap gap-3 mb-4">
        {groups.map((group) => (
          <label
            key={group.name}
            className="flex items-center gap-2 border border-black rounded-lg px-3 py-2 cursor-pointer transition"
          >
            <input type="checkbox" checked onChange={() => handleRemoveColor(group.name)} />
            <span className="w-4 h-4 rounded-full border shrink-0" style={{ backgroundColor: group.hex }} />
            <span className="text-sm">{group.name}</span>
          </label>
        ))}
        <button
          type="button"
          onClick={() => setColorPickerOpen(true)}
          className="flex items-center gap-1 text-sm border border-dashed rounded-lg px-3 py-2 hover:border-black transition"
        >
          <Plus size={14} /> Otro color
        </button>
      </div>

      <div className="flex flex-col gap-3">
        {groups.map((group) => (
          <div key={group.name} className="bg-gray-50 rounded-xl p-4">
            <div className="flex items-center gap-2 mb-3">
              <span className="w-4 h-4 rounded-full border shrink-0" style={{ backgroundColor: group.hex }} />
              <span className="text-sm font-medium">{group.name}</span>
            </div>
            <div className="flex flex-wrap gap-4">
              {SIZE_ORDER.map((size) => (
                <label key={size} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={Boolean(group.sizes[size])}
                    onChange={() => handleToggleSize(group.name, size)}
                  />
                  {size}
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>

      <ColorPickerModal
        open={colorPickerOpen}
        existingNames={groups.map((g) => g.name)}
        onCancel={() => setColorPickerOpen(false)}
        onConfirm={handleCreateCustomColor}
      />
    </div>
  )
}
