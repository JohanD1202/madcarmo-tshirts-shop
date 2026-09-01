'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { changeCapColorAction } from '@/lib/actions/admin_caps_actions'
import { getColorValue } from '@/lib/constants/color_map'
import { useToast } from '@/contexts/ToastContext'
import Modal from './Modal'
import FormAlert from './FormAlert'
import CapColorSwatchPicker from './CapColorSwatchPicker'

type CapVariantChangeModalProps = {
  open: boolean
  capId: string
  capName: string
  // Nombre del color actual de la gorra (Admin -> Stock lo trae en la fila
  // de variante: admin_variant_stock.color sale de cap.color).
  currentColor: string
  onClose: () => void
  onSaved: () => void
}

// "Cambiar Variante" de Admin -> Stock -> Actualizar Stock para GORRAS. Una
// gorra tiene una única variante (talla 'U' fija) y su único eje editable es
// el color: se reutiliza EXACTAMENTE el mismo CapColorSwatchPicker que usa
// CapForm (y las 3 pantallas de Carga/Edición Masiva) contra el catálogo
// compartido KNOWN_COLORS, y se persiste con changeCapColorAction, un
// wrapper sobre el mismo servicio updateCap. Sin tocar inventario/reservas.
export default function CapVariantChangeModal({
  open,
  capId,
  capName,
  currentColor,
  onClose,
  onSaved,
}: CapVariantChangeModalProps) {
  if (!open) return null
  return (
    <CapVariantChangeModalContent
      key={`${capId}:${currentColor}`}
      capId={capId}
      capName={capName}
      currentColor={currentColor}
      onClose={onClose}
      onSaved={onSaved}
    />
  )
}

function CapVariantChangeModalContent({
  capId,
  capName,
  currentColor,
  onClose,
  onSaved,
}: Omit<CapVariantChangeModalProps, 'open'>) {
  const router = useRouter()
  const { showToast } = useToast()
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | undefined>()

  const [colorName, setColorName] = useState(currentColor)
  // El hex se resuelve con la misma función que usa CapColorSwatchPicker/
  // ColorSelector en toda la app — no una paleta propia.
  const [colorHex, setColorHex] = useState(getColorValue(currentColor))

  const unchanged = colorName.trim().toLowerCase() === currentColor.trim().toLowerCase()

  function handleSave() {
    setError(undefined)
    startTransition(async () => {
      const result = await changeCapColorAction(capId, colorName, colorHex)
      if (result.error) {
        setError(result.error)
        return
      }
      showToast('Variante actualizada')
      onSaved()
      router.refresh()
      onClose()
    })
  }

  return (
    <Modal
      open
      title="Cambiar Variante"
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
            disabled={isPending || unchanged}
            className="px-4 py-2 rounded-lg text-sm text-white bg-black hover:bg-gray-800 transition disabled:opacity-50 flex items-center gap-2"
          >
            {isPending && <Loader2 size={14} className="animate-spin" />}
            Guardar
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm font-medium">{capName}</p>
        <FormAlert error={error} />
        <div>
          <label className="block text-sm font-medium mb-2">Color</label>
          <CapColorSwatchPicker
            color={colorName}
            colorHex={colorHex}
            onChange={({ color, colorHex }) => {
              setColorName(color)
              setColorHex(colorHex)
            }}
          />
        </div>
      </div>
    </Modal>
  )
}
