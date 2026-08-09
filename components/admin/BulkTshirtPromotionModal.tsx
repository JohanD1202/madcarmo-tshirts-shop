'use client'

import { useState } from 'react'
import type { Promotion } from '@/types/database'
import Modal from './Modal'
import BulkPromotionsPicker from './BulkPromotionsPicker'

type BulkTshirtPromotionModalProps = {
  availablePromotions: Promotion[]
  initialPromotionId: string | null
  hasOverride: boolean
  onCancel: () => void
  onSave: (promotionId: string | null) => void
  onClear: () => void
}

// Modal de override individual de promoción para una tarjeta de Carga
// Masiva. Reutiliza BulkPromotionsPicker tal cual (el mismo componente que
// ya usa "Configuración para todas las camisetas" — que a su vez reutiliza
// formatDiscount, igual que TshirtPromotionsPanel en el CRUD individual):
// selección única, visualmente checkbox. Guardar aquí (incluso guardar "sin
// promoción") solo afecta a ESTA camiseta; "Usar promoción global" quita el
// override por completo (vuelve a heredar lo que diga la configuración
// global, sea cual sea).
//
// BulkTshirtCard solo monta este componente mientras el modal está abierto
// (ver comentario equivalente en BulkTshirtPriceModal) — evita sincronizar
// `initialPromotionId` con un useEffect.
export default function BulkTshirtPromotionModal({
  availablePromotions,
  initialPromotionId,
  hasOverride,
  onCancel,
  onSave,
  onClear,
}: BulkTshirtPromotionModalProps) {
  const [promotionId, setPromotionId] = useState<string | null>(initialPromotionId)

  return (
    <Modal
      open
      title="Promoción individual"
      onClose={onCancel}
      footer={
        <>
          {hasOverride && (
            <button
              type="button"
              onClick={onClear}
              className="mr-auto px-4 py-2 rounded-lg text-sm text-gray-500 hover:text-black dark:text-gray-400 dark:hover:text-gray-100 transition"
            >
              Usar promoción global
            </button>
          )}
          <button type="button" onClick={onCancel} className="px-4 py-2 rounded-lg text-sm border dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 transition">
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => onSave(promotionId)}
            className="px-4 py-2 rounded-lg text-sm text-white bg-black hover:bg-gray-800 transition"
          >
            Guardar
          </button>
        </>
      }
    >
      <BulkPromotionsPicker availablePromotions={availablePromotions} value={promotionId} onChange={setPromotionId} />
    </Modal>
  )
}
