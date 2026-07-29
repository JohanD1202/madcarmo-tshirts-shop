'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { Promotion } from '@/types/database'
import type { PromotionForTshirt } from '@/lib/services/promotions_service'
import { applyPromotionToTshirtAction, removePromotionTargetAction } from '@/lib/actions/admin_promotions_actions'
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

// Una camiseta solo puede tener una promoción EFECTIVA a la vez: heredada
// (de categoría o etiqueta, ver getPromotionsForTshirt — esa lógica no se
// toca) o manual, nunca ambas ni dos manuales juntas. Visualmente son
// checkbox, pero se comportan como selección única: marcar una bloquea el
// resto, desmarcarla libera todas — sin diálogo de confirmación, cada click
// persiste al instante (igual que TshirtVariantsManager).
export default function TshirtPromotionsPanel({ tshirtId, applied, availablePromotions }: TshirtPromotionsPanelProps) {
  const router = useRouter()
  const [state, setState] = useState<{ error?: string; success?: string }>({})
  const [isPending, startTransition] = useTransition()

  const inherited = applied.filter((p) => p.source !== 'product')
  const manual = applied.find((p) => p.source === 'product')
  const hasInherited = inherited.length > 0

  function handleToggle(promotion: Promotion) {
    setState({})

    if (manual && manual.id === promotion.id) {
      startTransition(async () => {
        const result = await removePromotionTargetAction(manual.targetId, tshirtId)
        if (result.error) return setState({ error: result.error })
        router.refresh()
      })
      return
    }

    startTransition(async () => {
      const result = await applyPromotionToTshirtAction(promotion.id, tshirtId)
      if (result.error) return setState({ error: result.error })
      router.refresh()
    })
  }

  return (
    <div className="bg-white rounded-2xl border p-6">
      <h2 className="font-semibold mb-4">Promociones</h2>

      <FormAlert error={state.error} success={state.success} />

      {hasInherited && (
        <div className="mb-4">
          <p className="text-sm font-medium mb-2">Promoción activa heredada</p>
          <ul className="flex flex-col gap-2">
            {inherited.map((promotion) => (
              <li key={promotion.targetId} className="text-sm bg-gray-50 rounded-lg px-3 py-2">
                <span className="text-green-600 mr-2">✓</span>
                <span className="font-medium">{promotion.name}</span>
                <span className="text-gray-500"> — {formatDiscount(promotion)}</span>
                {!promotion.inEffect && <span className="text-gray-400 ml-2">(no vigente aún/ya)</span>}
                <p className="text-xs text-gray-400 mt-1 ml-6">
                  Heredada desde {promotion.source === 'category' ? 'categoría' : 'etiqueta'} {promotion.sourceName ?? ''}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {applied.length === 0 && (
        <p className="text-sm text-gray-400 mb-4">Aún no tiene promociones aplicadas</p>
      )}

      {availablePromotions.length > 0 && (
        <div>
          {!hasInherited && <p className="text-sm font-medium mb-2">Promociones</p>}
          <ul className="flex flex-col gap-2">
            {availablePromotions.map((promotion) => {
              const checked = manual?.id === promotion.id
              const disabled = isPending || hasInherited || (manual !== undefined && !checked)
              return (
                <li key={promotion.id}>
                  <label
                    className={`flex items-center gap-2 text-sm border rounded-lg px-3 py-2 transition ${
                      checked ? 'border-black bg-gray-50' : 'border-gray-200'
                    } ${disabled && !checked ? 'opacity-50' : 'cursor-pointer'}`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={disabled}
                      onChange={() => handleToggle(promotion)}
                    />
                    <span className="font-medium">{promotion.name}</span>
                    <span className="text-gray-500">— {formatDiscount(promotion)}</span>
                  </label>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
