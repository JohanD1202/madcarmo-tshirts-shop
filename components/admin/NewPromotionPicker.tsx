'use client'

import type { Promotion } from '@/types/database'
import { formatDiscount } from '@/lib/utils/format_discount'

type NewPromotionPickerProps = {
  availablePromotions: Promotion[]
  selectedId: string | null
  onChange: (id: string | null) => void
}

// Selección de una promoción manual en el formulario de creación — mismo
// checkbox de selección única (marcar una desmarca la anterior) que
// TshirtPromotionsPanel/ComboPromotionsPanel usan en edición, pero sin
// "promoción heredada" (no aplica: el producto todavía no tiene
// categoría/etiqueta/género persistidos contra los cuales calcularla, ver
// getPromotionsForTshirt) ni persistencia inmediata por click — acá solo
// guarda el id elegido en el borrador del formulario; se aplica recién al
// crear el producto (ver createTshirtAction/createComboAction), en el mismo
// submit que el resto de los campos. Las promociones heredadas por
// colección/etiqueta/género seguirán aplicando solas después de creado,
// sin que este panel tenga que saber nada de eso.
export default function NewPromotionPicker({ availablePromotions, selectedId, onChange }: NewPromotionPickerProps) {
  if (availablePromotions.length === 0) {
    return <p className="text-sm text-gray-400 dark:text-gray-500">No hay promociones activas para aplicar.</p>
  }

  return (
    <ul className="flex flex-col gap-2">
      {availablePromotions.map((promotion) => {
        const checked = selectedId === promotion.id
        return (
          <li key={promotion.id}>
            <label
              className={`flex items-center gap-2 text-sm border rounded-lg px-3 py-2 transition cursor-pointer ${
                checked ? 'border-black dark:border-gray-100 bg-gray-50 dark:bg-gray-800' : 'border-gray-200 dark:border-gray-800'
              }`}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => onChange(checked ? null : promotion.id)}
              />
              <span className="font-medium">{promotion.name}</span>
              <span className="text-gray-500 dark:text-gray-400">— {formatDiscount(promotion)}</span>
            </label>
          </li>
        )
      })}
    </ul>
  )
}
