'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { Campaign, CampaignType } from '@/types/database'
import { CAMPAIGN_TYPE_OPTIONS } from '@/lib/constants/campaign_types'
import { createCampaignAction, updateCampaignAction } from '@/lib/actions/admin_campaigns_actions'
import FormAlert from './FormAlert'

// datetime-local necesita "YYYY-MM-DDTHH:mm"; los timestamps de Supabase
// vienen en ISO con offset/zona — se recorta a los primeros 16 caracteres.
// Mismo patrón que PromotionForm.tsx.
function toDatetimeLocal(value: string | null): string {
  return value ? value.slice(0, 16) : ''
}

type CampaignFormProps =
  | { mode: 'create'; onDone: () => void }
  | { mode: 'edit'; campaign: Campaign; onDone: () => void }

export default function CampaignForm(props: CampaignFormProps) {
  const { mode, onDone } = props
  const initial = mode === 'edit' ? props.campaign : null
  const router = useRouter()

  const [name, setName] = useState(initial?.name ?? '')
  const [campaignType, setCampaignType] = useState<CampaignType>(initial?.campaign_type ?? 'navidad')
  const [startsAt, setStartsAt] = useState(toDatetimeLocal(initial?.starts_at ?? null))
  const [endsAt, setEndsAt] = useState(toDatetimeLocal(initial?.ends_at ?? null))
  const [homeMessage, setHomeMessage] = useState(initial?.home_message ?? '')

  const [state, setState] = useState<{ error?: string; success?: string }>({})
  const [isPending, startTransition] = useTransition()

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setState({})

    const trimmedName = name.trim()
    if (!trimmedName) return setState({ error: 'El nombre es requerido' })
    if (!startsAt || !endsAt) return setState({ error: 'La fecha de inicio y finalización son requeridas' })
    if (new Date(endsAt) <= new Date(startsAt)) {
      return setState({ error: 'La fecha de finalización debe ser posterior a la fecha de inicio' })
    }

    const formData = new FormData()
    formData.set('name', trimmedName)
    formData.set('campaign_type', campaignType)
    formData.set('starts_at', startsAt)
    formData.set('ends_at', endsAt)
    formData.set('home_message', homeMessage.trim())

    if (mode === 'create') {
      startTransition(async () => {
        const result = await createCampaignAction({}, formData)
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
      const result = await updateCampaignAction({}, formData)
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
          placeholder="Ej: Navidad 2026"
          className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm"
        />
      </div>

      <div>
        <label className="block text-sm font-medium mb-2">Tipo de campaña</label>
        <select
          value={campaignType}
          onChange={(e) => setCampaignType(e.target.value as CampaignType)}
          className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm bg-white"
        >
          {CAMPAIGN_TYPE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <div>
          <label className="block text-sm font-medium mb-2">Inicia</label>
          <input
            type="datetime-local"
            value={startsAt}
            onChange={(e) => setStartsAt(e.target.value)}
            className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium mb-2">Termina</label>
          <input
            type="datetime-local"
            value={endsAt}
            onChange={(e) => setEndsAt(e.target.value)}
            className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm"
          />
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium mb-2">Texto para el Home (opcional)</label>
        <input
          type="text"
          value={homeMessage}
          onChange={(e) => setHomeMessage(e.target.value)}
          placeholder="Si se deja vacío, se usa el nombre del tipo de campaña"
          className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm"
        />
      </div>

      <div className="flex gap-3">
        <button
          type="submit"
          disabled={isPending}
          className="bg-black text-white px-5 py-3 rounded-lg hover:bg-gray-800 transition disabled:opacity-50 text-sm font-medium"
        >
          {isPending ? 'Guardando...' : mode === 'create' ? 'Crear campaña' : 'Guardar cambios'}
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
