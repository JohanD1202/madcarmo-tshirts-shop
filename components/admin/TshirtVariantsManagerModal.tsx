'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import type { AdminVariantStockRow } from '@/types/database'
import type { DraftVariant } from './BulkVariantsPicker'
import { persistTshirtVariantsDraft } from '@/lib/admin/tshirt_variants_persist'
import { useToast } from '@/contexts/ToastContext'
import Modal from './Modal'
import FormAlert from './FormAlert'
import TshirtVariantsManager from './TshirtVariantsManager'

type TshirtVariantsManagerModalProps = {
  open: boolean
  tshirtId: string
  tshirtName: string
  // Variantes actuales del producto tal como las devuelve Admin -> Stock
  // (getAdminVariantStockRowsForProductAction) — se usan tanto para
  // precargar el selector como para diffear al guardar.
  currentVariants: AdminVariantStockRow[]
  onClose: () => void
  // El modal padre ("Actualizar Stock") vuelve a cargar sus variantes.
  onSaved: () => void
}

// "Nueva variante" de Admin -> Stock -> Actualizar Stock: NO es un sistema
// de variantes nuevo. Monta el MISMO TshirtVariantsManager (envoltorio de
// BulkVariantsPicker: ColorSelector/SizeSelector/ColorPickerModal, la
// grilla color x talla) que ya usan crear/editar camisetas, y persiste el
// borrador con persistTshirtVariantsDraft — que reutiliza las mismas Server
// Actions (addVariantAction/deleteVariantAction/setTshirtVariantStockAction/
// checkTshirtVariantsDeletableAction) y el mismo diff (diffVariants) que el
// submit de TshirtForm.tsx. Solo camisetas: para Gorras (una única variante
// de talla fija 'U') el botón equivalente es "Cambiar Variante", que edita
// su único eje editable —el color— vía CapVariantChangeModal.
export default function TshirtVariantsManagerModal({
  open,
  tshirtId,
  tshirtName,
  currentVariants,
  onClose,
  onSaved,
}: TshirtVariantsManagerModalProps) {
  if (!open) return null
  return (
    <TshirtVariantsManagerModalContent
      key={tshirtId}
      tshirtId={tshirtId}
      tshirtName={tshirtName}
      currentVariants={currentVariants}
      onClose={onClose}
      onSaved={onSaved}
    />
  )
}

function TshirtVariantsManagerModalContent({
  tshirtId,
  tshirtName,
  currentVariants,
  onClose,
  onSaved,
}: Omit<TshirtVariantsManagerModalProps, 'open'>) {
  const router = useRouter()
  const { showToast } = useToast()
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | undefined>()

  // Semilla del borrador: las variantes que ya existen, con su inventario
  // actual (vacío si la variante no está gestionada — mismo criterio que
  // TshirtForm en modo edición, nunca se inventa un 0).
  const [draft, setDraft] = useState<DraftVariant[]>(() =>
    currentVariants.map((v) => ({
      color: v.color,
      size: v.size,
      stock: v.is_managed ? String(v.on_hand ?? 0) : '',
    }))
  )

  const originalVariants = useMemo(
    () => currentVariants.map((v) => ({ id: v.variant_id, color: v.color, size: v.size })),
    [currentVariants]
  )
  const originalStockById = useMemo(
    () =>
      Object.fromEntries(
        currentVariants.filter((v) => v.is_managed).map((v) => [v.variant_id, v.on_hand ?? 0])
      ),
    [currentVariants]
  )

  function handleSave() {
    setError(undefined)
    startTransition(async () => {
      const result = await persistTshirtVariantsDraft({
        tshirtId,
        originalVariants,
        originalStockById,
        draft,
      })
      if (result.error) {
        setError(result.error)
        return
      }
      showToast('Variantes actualizadas')
      onSaved()
      router.refresh()
      onClose()
    })
  }

  return (
    <Modal
      open
      title="Nueva variante"
      size="lg"
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            className="px-4 py-2 rounded-lg text-sm border dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 transition disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={isPending}
            className="px-4 py-2 rounded-lg text-sm text-white bg-black hover:bg-gray-800 transition disabled:opacity-50 flex items-center gap-2"
          >
            {isPending && <Loader2 size={14} className="animate-spin" />}
            Guardar
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm font-medium">{tshirtName}</p>
        <FormAlert error={error} />
        <TshirtVariantsManager value={draft} onChange={setDraft} />
      </div>
    </Modal>
  )
}
