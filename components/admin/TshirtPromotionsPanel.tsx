'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { X } from 'lucide-react'
import type { Promotion } from '@/types/database'
import type { PromotionForTshirt } from '@/lib/services/promotions_service'
import { applyPromotionToTshirtAction, removePromotionTargetAction } from '@/lib/actions/admin_promotions_actions'
import ConfirmDialog from './ConfirmDialog'
import FormAlert from './FormAlert'

type TshirtPromotionsPanelProps = {
  tshirtId: string
  applied: PromotionForTshirt[]
  availablePromotions: Promotion[]
}

function formatDiscount(promotion: Pick<Promotion, 'discount_type' | 'discount_value'>): string {
  if (promotion.discount_type === 'free_shipping') return 'Envío gratis'
  if (promotion.discount_type === 'percentage') return `${promotion.discount_value}%`
  return `$${promotion.discount_value.toLocaleString('es-CO')}`
}

export default function TshirtPromotionsPanel({ tshirtId, applied, availablePromotions }: TshirtPromotionsPanelProps) {
  const router = useRouter()
  const [selectedId, setSelectedId] = useState('')
  const [confirmApply, setConfirmApply] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState<{ targetId: string; name: string } | null>(null)
  const [state, setState] = useState<{ error?: string; success?: string }>({})
  const [isPending, startTransition] = useTransition()

  const selectedPromotion = availablePromotions.find((p) => p.id === selectedId)

  function handleApply() {
    if (!selectedId) return
    startTransition(async () => {
      const result = await applyPromotionToTshirtAction(selectedId, tshirtId)
      setConfirmApply(false)
      if (result.error) return setState({ error: result.error })
      setState({ success: 'Promoción aplicada' })
      setSelectedId('')
      router.refresh()
    })
  }

  function handleRemove() {
    if (!confirmRemove) return
    startTransition(async () => {
      const result = await removePromotionTargetAction(confirmRemove.targetId, tshirtId)
      setConfirmRemove(null)
      if (result.error) return setState({ error: result.error })
      router.refresh()
    })
  }

  return (
    <div className="bg-white rounded-2xl border p-6">
      <h2 className="font-semibold mb-4">Promociones</h2>

      <FormAlert error={state.error} success={state.success} />

      {applied.length === 0 ? (
        <p className="text-sm text-gray-400 mb-4">Esta camiseta no tiene promociones aplicadas</p>
      ) : (
        <ul className="flex flex-col gap-2 mb-4">
          {applied.map((promotion) => (
            <li key={promotion.targetId} className="flex items-center justify-between text-sm bg-gray-50 rounded-lg px-3 py-2">
              <span>
                <span className="font-medium">{promotion.name}</span>
                <span className="text-gray-500"> — {formatDiscount(promotion)}</span>
                <span className="text-gray-400 ml-2">
                  {promotion.source === 'category' ? '(heredada de categoría)' : ''}
                  {!promotion.inEffect ? ' (no vigente aún/ya)' : ''}
                </span>
              </span>
              {promotion.source === 'product' && (
                <button
                  type="button"
                  onClick={() => setConfirmRemove({ targetId: promotion.targetId, name: promotion.name })}
                  className="text-gray-400 hover:text-red-600 transition"
                  aria-label={`Quitar ${promotion.name}`}
                >
                  <X size={14} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {availablePromotions.length > 0 && (
        <div className="flex flex-col sm:flex-row gap-3">
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="flex-1 border rounded-lg px-4 py-2 outline-none focus:ring-2 focus:ring-black text-sm bg-white"
          >
            <option value="">Selecciona una promoción...</option>
            {availablePromotions.map((promotion) => (
              <option key={promotion.id} value={promotion.id}>{promotion.name}</option>
            ))}
          </select>
          <button
            type="button"
            disabled={!selectedId}
            onClick={() => setConfirmApply(true)}
            className="bg-black text-white px-4 py-2 rounded-lg text-sm hover:bg-gray-800 transition disabled:opacity-50"
          >
            Asignar
          </button>
        </div>
      )}

      <ConfirmDialog
        open={confirmApply}
        title="Aplicar promoción"
        description={selectedPromotion ? `Se aplicará "${selectedPromotion.name}" a esta camiseta.` : undefined}
        confirmLabel="Aplicar"
        pending={isPending}
        onCancel={() => setConfirmApply(false)}
        onConfirm={handleApply}
      />

      <ConfirmDialog
        open={confirmRemove !== null}
        title="Quitar promoción"
        description={confirmRemove ? `Se quitará "${confirmRemove.name}" de esta camiseta.` : undefined}
        confirmLabel="Quitar"
        danger
        pending={isPending}
        onCancel={() => setConfirmRemove(null)}
        onConfirm={handleRemove}
      />
    </div>
  )
}
