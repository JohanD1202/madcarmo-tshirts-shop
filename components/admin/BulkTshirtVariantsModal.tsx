'use client'

import { useState } from 'react'
import Modal from './Modal'
import BulkVariantsPicker, { type DraftVariant } from './BulkVariantsPicker'

type BulkTshirtVariantsModalProps = {
  initialVariants: DraftVariant[]
  hasOverride: boolean
  onCancel: () => void
  onSave: (variants: DraftVariant[]) => void
  onClear: () => void
}

// Modal de override individual de variantes para una tarjeta de Carga
// Masiva. Reutiliza BulkVariantsPicker tal cual (el mismo componente que ya
// usa "Configuración para todas las camisetas" — que a su vez reutiliza
// ColorPickerModal/SIZE_ORDER, igual que TshirtVariantsManager en el CRUD
// individual): no hay ningún selector de variantes nuevo, solo un modal que
// lo aloja. Guardar aquí solo afecta a ESTA camiseta.
//
// BulkTshirtCard solo monta este componente mientras el modal está abierto
// (ver comentario equivalente en BulkTshirtPriceModal) — evita sincronizar
// `initialVariants` con un useEffect.
export default function BulkTshirtVariantsModal({
  initialVariants,
  hasOverride,
  onCancel,
  onSave,
  onClear,
}: BulkTshirtVariantsModalProps) {
  const [variants, setVariants] = useState<DraftVariant[]>(initialVariants)
  const [error, setError] = useState('')

  function handleSave() {
    if (variants.length === 0) return setError('Selecciona al menos una variante (color y talla)')
    onSave(variants)
  }

  return (
    <Modal
      open
      title="Variantes individuales"
      size="lg"
      onClose={onCancel}
      footer={
        <>
          {hasOverride && (
            <button
              type="button"
              onClick={onClear}
              className="mr-auto px-4 py-2 rounded-lg text-sm text-gray-500 hover:text-black dark:text-gray-400 dark:hover:text-gray-100 transition"
            >
              Usar variantes globales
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
      <BulkVariantsPicker value={variants} onChange={setVariants} />
    </Modal>
  )
}
