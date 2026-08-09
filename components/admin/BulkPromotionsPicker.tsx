'use client'

import type { Promotion } from '@/types/database'
import { formatDiscount } from '@/lib/utils/format_discount'

type BulkPromotionsPickerProps = {
  availablePromotions: Promotion[]
  value: string | null
  onChange: (promotionId: string | null) => void
}

// Selección de UNA promoción para aplicar a TODAS las camisetas del lote —
// misma regla que TshirtPromotionsPanel (una camiseta solo puede tener una
// promoción manual efectiva a la vez: visualmente checkbox, selección
// única) y mismo formato de descuento (formatDiscount). En borrador:
// applyPromotionToTshirt (reutilizado de promotions_service) recién se
// llama al guardar, una vez por camiseta creada — ver createTshirtsBulkAction.
export default function BulkPromotionsPicker({ availablePromotions, value, onChange }: BulkPromotionsPickerProps) {
  function handleToggle(promotion: Promotion) {
    onChange(value === promotion.id ? null : promotion.id)
  }

  return (
    <div>
      <h3 className="font-semibold mb-4">Promociones</h3>

      {availablePromotions.length === 0 ? (
        <p className="text-sm text-gray-400 dark:text-gray-500">No hay promociones activas para aplicar.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {availablePromotions.map((promotion) => {
            const checked = value === promotion.id
            return (
              <li key={promotion.id}>
                <label
                  className={`flex items-center gap-2 text-sm border rounded-lg px-3 py-2 cursor-pointer transition ${
                    checked ? 'border-black dark:border-gray-100 bg-gray-50 dark:bg-gray-800' : 'border-gray-200 dark:border-gray-800'
                  }`}
                >
                  <input type="checkbox" checked={checked} onChange={() => handleToggle(promotion)} />
                  <span className="font-medium">{promotion.name}</span>
                  <span className="text-gray-500 dark:text-gray-400">— {formatDiscount(promotion)}</span>
                </label>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
