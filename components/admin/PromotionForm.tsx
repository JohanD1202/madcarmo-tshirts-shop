'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { Campaign, Promotion, PromotionDiscountType } from '@/types/database'
import { createPromotionAction, updatePromotionAction } from '@/lib/actions/admin_promotions_actions'
import FormAlert from './FormAlert'

const DISCOUNT_TYPE_OPTIONS: { value: PromotionDiscountType; label: string }[] = [
  { value: 'percentage', label: 'Porcentaje (%)' },
  { value: 'fixed_amount', label: 'Monto fijo ($)' },
  { value: 'free_shipping', label: 'Envío gratis' },
]

// datetime-local necesita "YYYY-MM-DDTHH:mm"; los timestamps de Supabase
// vienen en ISO con offset/zona — se recorta a los primeros 16 caracteres.
function toDatetimeLocal(value: string | null): string {
  return value ? value.slice(0, 16) : ''
}

type PromotionFormProps =
  | { mode: 'create'; campaigns: Campaign[]; onDone: () => void }
  | { mode: 'edit'; promotion: Promotion; campaigns: Campaign[]; onDone: () => void }

export default function PromotionForm(props: PromotionFormProps) {
  const { mode, campaigns, onDone } = props
  const initial = mode === 'edit' ? props.promotion : null
  const router = useRouter()

  const [name, setName] = useState(initial?.name ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [discountType, setDiscountType] = useState<PromotionDiscountType>(initial?.discount_type ?? 'percentage')
  const [discountValue, setDiscountValue] = useState(initial ? String(initial.discount_value) : '')
  const [startsAt, setStartsAt] = useState(toDatetimeLocal(initial?.starts_at ?? null))
  const [endsAt, setEndsAt] = useState(toDatetimeLocal(initial?.ends_at ?? null))
  const [campaignId, setCampaignId] = useState(initial?.campaign_id ?? '')

  const [state, setState] = useState<{ error?: string; success?: string }>({})
  const [isPending, startTransition] = useTransition()

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setState({})

    const trimmedName = name.trim()
    if (!trimmedName) return setState({ error: 'El nombre es requerido' })

    const effectiveValue = discountType === 'free_shipping' ? '0' : discountValue
    const value = Number(effectiveValue)
    if (!effectiveValue || Number.isNaN(value) || value < 0) {
      return setState({ error: 'El valor del descuento debe ser un número válido' })
    }
    if (discountType === 'percentage' && value > 100) {
      return setState({ error: 'Un descuento porcentual no puede superar 100' })
    }

    const formData = new FormData()
    formData.set('name', trimmedName)
    formData.set('description', description.trim())
    formData.set('discount_type', discountType)
    formData.set('discount_value', effectiveValue)
    formData.set('starts_at', startsAt)
    formData.set('ends_at', endsAt)
    formData.set('campaign_id', campaignId)

    if (mode === 'create') {
      startTransition(async () => {
        const result = await createPromotionAction({}, formData)
        setState(result)
        if (!result.error) {
          router.refresh()
          onDone()
        }
      })
      return
    }

    formData.set('id', initial!.id)

    startTransition(async () => {
      const result = await updatePromotionAction({}, formData)
      setState(result)
      if (!result.error) {
        router.refresh()
        onDone()
      }
    })
  }

  return (
    <form onSubmit={handleSubmit} className="bg-white rounded-2xl border p-6 flex flex-col gap-5">
      <FormAlert error={state.error} success={state.success} />

      <div>
        <label className="block text-sm font-medium mb-2">Nombre</label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ej: Black Friday"
          className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm"
        />
      </div>

      <div>
        <label className="block text-sm font-medium mb-2">Descripción</label>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={2}
          placeholder="Opcional"
          className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm resize-none"
        />
      </div>

      <div>
        <label className="block text-sm font-medium mb-2">Campaña (opcional)</label>
        <select
          value={campaignId}
          onChange={(e) => setCampaignId(e.target.value)}
          className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm bg-white"
        >
          <option value="">Sin campaña</option>
          {campaigns.map((campaign) => (
            <option key={campaign.id} value={campaign.id}>{campaign.name}</option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <div>
          <label className="block text-sm font-medium mb-2">Tipo de descuento</label>
          <select
            value={discountType}
            onChange={(e) => setDiscountType(e.target.value as PromotionDiscountType)}
            className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm bg-white"
          >
            {DISCOUNT_TYPE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium mb-2">
            Valor {discountType === 'percentage' ? '(%)' : discountType === 'fixed_amount' ? '(COP)' : ''}
          </label>
          <input
            type="number"
            value={discountValue}
            onChange={(e) => setDiscountValue(e.target.value)}
            disabled={discountType === 'free_shipping'}
            placeholder={discountType === 'free_shipping' ? 'No aplica' : 'Ej: 20'}
            className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm disabled:bg-gray-50 disabled:text-gray-400"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <div>
          <label className="block text-sm font-medium mb-2">Inicia (opcional)</label>
          <input
            type="datetime-local"
            value={startsAt}
            onChange={(e) => setStartsAt(e.target.value)}
            className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium mb-2">Termina (opcional)</label>
          <input
            type="datetime-local"
            value={endsAt}
            onChange={(e) => setEndsAt(e.target.value)}
            className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm"
          />
        </div>
      </div>

      <div className="flex gap-3">
        <button
          type="submit"
          disabled={isPending}
          className="bg-black text-white px-5 py-3 rounded-lg hover:bg-gray-800 transition disabled:opacity-50 text-sm font-medium"
        >
          {isPending ? 'Guardando...' : mode === 'create' ? 'Crear promoción' : 'Guardar cambios'}
        </button>
        <button
          type="button"
          onClick={onDone}
          disabled={isPending}
          className="border px-5 py-3 rounded-lg hover:bg-gray-50 transition text-sm disabled:opacity-50"
        >
          Cancelar
        </button>
      </div>
    </form>
  )
}
