'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { X } from 'lucide-react'
import type { Category } from '@/types/database'
import type { PromotionTargetView } from '@/lib/services/promotions_service'
import {
  applyPromotionToTshirtAction,
  applyPromotionToCategoryAction,
  removePromotionTargetAction,
} from '@/lib/actions/admin_promotions_actions'
import ConfirmDialog from './ConfirmDialog'
import FormAlert from './FormAlert'

type PromotionTargetPickerProps = {
  promotionId: string
  targets: PromotionTargetView[]
  categories: Category[]
  tshirts: { id: string; name: string }[]
}

export default function PromotionTargetPicker({ promotionId, targets, categories, tshirts }: PromotionTargetPickerProps) {
  const router = useRouter()
  const [picker, setPicker] = useState<'category' | 'tshirt' | null>(null)
  const [selectedId, setSelectedId] = useState('')
  const [confirmApply, setConfirmApply] = useState(false)
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null)
  const [state, setState] = useState<{ error?: string; success?: string }>({})
  const [isPending, startTransition] = useTransition()

  const selectedName =
    picker === 'category'
      ? categories.find((c) => c.id === selectedId)?.name
      : tshirts.find((t) => t.id === selectedId)?.name

  function handleApply() {
    if (!picker || !selectedId) return

    startTransition(async () => {
      const result =
        picker === 'category'
          ? await applyPromotionToCategoryAction(promotionId, selectedId)
          : await applyPromotionToTshirtAction(promotionId, selectedId)

      setConfirmApply(false)

      if (result.error) {
        setState({ error: result.error })
        return
      }

      setState({ success: 'Promoción aplicada' })
      setPicker(null)
      setSelectedId('')
      router.refresh()
    })
  }

  function handleRemove() {
    if (!confirmRemoveId) return

    startTransition(async () => {
      const result = await removePromotionTargetAction(confirmRemoveId)
      setConfirmRemoveId(null)

      if (result.error) {
        setState({ error: result.error })
        return
      }

      router.refresh()
    })
  }

  return (
    <div className="mt-4 border-t pt-4">
      <FormAlert error={state.error} success={state.success} />

      <p className="text-sm font-medium mb-3">Aplicado a</p>

      {targets.length === 0 ? (
        <p className="text-sm text-gray-400 mb-4">Todavía no se ha aplicado a ninguna camiseta ni categoría</p>
      ) : (
        <ul className="flex flex-col gap-2 mb-4">
          {targets.map((target) => (
            <li key={target.id} className="flex items-center justify-between text-sm bg-gray-50 rounded-lg px-3 py-2">
              <span>
                <span className="text-gray-400 mr-2">{target.type === 'category' ? 'Categoría' : 'Camiseta'}</span>
                {target.name}
              </span>
              <button
                type="button"
                onClick={() => setConfirmRemoveId(target.id)}
                className="text-gray-400 hover:text-red-600 transition"
                aria-label={`Quitar ${target.name}`}
              >
                <X size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}

      {picker ? (
        <div className="flex flex-col sm:flex-row gap-3">
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="flex-1 border rounded-lg px-4 py-2 outline-none focus:ring-2 focus:ring-black text-sm bg-white"
          >
            <option value="">
              {picker === 'category' ? 'Selecciona una categoría...' : 'Selecciona una camiseta...'}
            </option>
            {(picker === 'category' ? categories : tshirts).map((item) => (
              <option key={item.id} value={item.id}>{item.name}</option>
            ))}
          </select>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={!selectedId}
              onClick={() => setConfirmApply(true)}
              className="bg-black text-white px-4 py-2 rounded-lg text-sm hover:bg-gray-800 transition disabled:opacity-50"
            >
              Aplicar
            </button>
            <button
              type="button"
              onClick={() => { setPicker(null); setSelectedId('') }}
              className="border px-4 py-2 rounded-lg text-sm hover:bg-gray-50 transition"
            >
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => setPicker('category')}
            className="text-sm border rounded-lg px-3 py-2 hover:border-black transition"
          >
            Aplicar a categoría
          </button>
          <button
            type="button"
            onClick={() => setPicker('tshirt')}
            className="text-sm border rounded-lg px-3 py-2 hover:border-black transition"
          >
            Aplicar a producto
          </button>
        </div>
      )}

      <ConfirmDialog
        open={confirmApply}
        title="Aplicar promoción"
        description={selectedName ? `Se aplicará esta promoción a "${selectedName}".` : undefined}
        confirmLabel="Aplicar"
        pending={isPending}
        onCancel={() => setConfirmApply(false)}
        onConfirm={handleApply}
      />

      <ConfirmDialog
        open={confirmRemoveId !== null}
        title="Quitar promoción"
        description="Esta acción no se puede deshacer."
        confirmLabel="Quitar"
        danger
        pending={isPending}
        onCancel={() => setConfirmRemoveId(null)}
        onConfirm={handleRemove}
      />
    </div>
  )
}
