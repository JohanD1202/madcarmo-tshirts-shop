'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { Promotion } from '@/types/database'
import type { PromotionForCombo } from '@/lib/services/promotions_service'
import { applyPromotionToComboAction, removePromotionTargetAction } from '@/lib/actions/admin_promotions_actions'
import { formatDiscount } from '@/lib/utils/format_discount'
import FormAlert from './FormAlert'

type ComboPromotionsPanelProps = {
  comboId: string
  applied: PromotionForCombo[]
  availablePromotions: Promotion[]
}

// Mismo componente que TshirtPromotionsPanel (selección única — marcar una
// bloquea el resto, sin diálogo de confirmación, cada click persiste al
// instante), reducido: Combos solo recibe targeting directo (ver
// 20260830010000_combo_promotion_targets.sql), así que no hay sección de
// "promoción heredada" — ver TshirtPromotionsPanel.tsx para el
// razonamiento completo del patrón de selección única.
export default function ComboPromotionsPanel({ comboId, applied, availablePromotions }: ComboPromotionsPanelProps) {
  const router = useRouter()
  const [state, setState] = useState<{ error?: string; success?: string }>({})
  const [isPending, startTransition] = useTransition()

  const manual = applied[0]

  function handleToggle(promotion: Promotion) {
    setState({})

    if (manual && manual.id === promotion.id) {
      startTransition(async () => {
        const result = await removePromotionTargetAction(manual.targetId, undefined, comboId)
        if (result.error) return setState({ error: result.error })
        router.refresh()
      })
      return
    }

    startTransition(async () => {
      const result = await applyPromotionToComboAction(promotion.id, comboId)
      if (result.error) return setState({ error: result.error })
      router.refresh()
    })
  }

  return (
    <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-6">
      <h2 className="font-semibold mb-4">Promociones</h2>

      <FormAlert error={state.error} success={state.success} />

      {applied.length === 0 && (
        <p className="text-sm text-gray-400 dark:text-gray-500 mb-4">Aún no tiene promociones aplicadas</p>
      )}

      {availablePromotions.length > 0 && (
        <ul className="flex flex-col gap-2">
          {availablePromotions.map((promotion) => {
            const checked = manual?.id === promotion.id
            const disabled = isPending || (manual !== undefined && !checked)
            return (
              <li key={promotion.id}>
                <label
                  className={`flex items-center gap-2 text-sm border rounded-lg px-3 py-2 transition ${
                    checked ? 'border-black dark:border-gray-100 bg-gray-50 dark:bg-gray-800' : 'border-gray-200 dark:border-gray-800'
                  } ${disabled && !checked ? 'opacity-50' : 'cursor-pointer'}`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={disabled}
                    onChange={() => handleToggle(promotion)}
                  />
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
