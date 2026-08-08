'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { Campaign, CampaignHeroMedia, CampaignType } from '@/types/database'
import { CAMPAIGN_TYPE_OPTIONS } from '@/lib/constants/campaign_types'
import { APPAREL_COLOR_PALETTE } from '@/lib/constants/color_palette'
import { createCampaignAction, updateCampaignAction } from '@/lib/actions/admin_campaigns_actions'
import ColorSelector from '@/components/ui/ColorSelector'
import CampaignHeroMediaManager from './CampaignHeroMediaManager'
import FormAlert from './FormAlert'
import { isoToBogotaDatetimeLocal } from '@/lib/utils/bogota_time'

type CampaignFormProps =
  | { mode: 'create'; onDone: () => void }
  | { mode: 'edit'; campaign: Campaign; heroMedia: CampaignHeroMedia[]; onDone: () => void }

const COUNTDOWN_COLOR_NAMES = APPAREL_COLOR_PALETTE.map((swatch) => swatch.name)

export default function CampaignForm(props: CampaignFormProps) {
  const { mode, onDone } = props
  const initial = mode === 'edit' ? props.campaign : null
  const router = useRouter()

  const [name, setName] = useState(initial?.name ?? '')
  const [campaignType, setCampaignType] = useState<CampaignType>(initial?.campaign_type ?? 'navidad')
  const [startsAt, setStartsAt] = useState(isoToBogotaDatetimeLocal(initial?.starts_at ?? null))
  const [endsAt, setEndsAt] = useState(isoToBogotaDatetimeLocal(initial?.ends_at ?? null))
  const [homeMessage, setHomeMessage] = useState(initial?.home_message ?? '')
  const [countdownBgColor, setCountdownBgColor] = useState(initial?.countdown_bg_color ?? '')
  const [countdownTextColor, setCountdownTextColor] = useState(initial?.countdown_text_color ?? '')
  const [heroTitle, setHeroTitle] = useState(initial?.hero_title ?? '')
  const [heroSubtitle, setHeroSubtitle] = useState(initial?.hero_subtitle ?? '')

  const [state, setState] = useState<{ error?: string; success?: string }>({})
  const [isPending, startTransition] = useTransition()

  const countdownColorsClash = Boolean(countdownBgColor) && countdownBgColor === countdownTextColor

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setState({})

    const trimmedName = name.trim()
    if (!trimmedName) return setState({ error: 'El nombre es requerido' })
    if (!startsAt || !endsAt) return setState({ error: 'La fecha de inicio y finalización son requeridas' })
    if (new Date(endsAt) <= new Date(startsAt)) {
      return setState({ error: 'La fecha de finalización debe ser posterior a la fecha de inicio' })
    }
    if (countdownColorsClash) {
      return setState({ error: 'El color de fondo y el color de letras deben ser diferentes' })
    }

    const formData = new FormData()
    formData.set('name', trimmedName)
    formData.set('campaign_type', campaignType)
    formData.set('starts_at', startsAt)
    formData.set('ends_at', endsAt)
    formData.set('home_message', homeMessage.trim())
    formData.set('countdown_bg_color', countdownBgColor)
    formData.set('countdown_text_color', countdownTextColor)
    formData.set('hero_title', heroTitle.trim())
    formData.set('hero_subtitle', heroSubtitle.trim())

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

      <div className="border-t pt-5">
        <h3 className="font-semibold text-sm mb-1">Barra de Contador</h3>
        <p className="text-xs text-gray-400 mb-4">
          Si no se elige un color, se usa el default de Madcarmo (fondo negro, letras blancas).
        </p>

        <div className="flex flex-col gap-4">
          <div>
            <p className="text-sm font-medium mb-2">Color de fondo</p>
            <ColorSelector
              colors={COUNTDOWN_COLOR_NAMES}
              isSelected={(color) => color === countdownBgColor}
              onSelect={(color) => setCountdownBgColor((current) => (current === color ? '' : color))}
            />
          </div>

          <div>
            <p className="text-sm font-medium mb-2">Color de letras</p>
            <ColorSelector
              colors={COUNTDOWN_COLOR_NAMES}
              isSelected={(color) => color === countdownTextColor}
              onSelect={(color) => setCountdownTextColor((current) => (current === color ? '' : color))}
            />
          </div>

          {countdownColorsClash && (
            <p className="text-sm text-red-600">El color de fondo y el color de letras deben ser diferentes</p>
          )}
        </div>
      </div>

      <div className="border-t pt-5">
        <h3 className="font-semibold text-sm mb-1">Hero</h3>
        <p className="text-xs text-gray-400 mb-4">
          Título y subtítulo mostrados sobre el Hero de campaña. Sin contenido automático.
        </p>

        <div className="flex flex-col gap-4">
          <div>
            <label className="block text-sm font-medium mb-2">Título (opcional)</label>
            <input
              type="text"
              value={heroTitle}
              onChange={(e) => setHeroTitle(e.target.value)}
              placeholder="Ej: Feliz Navidad"
              className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-2">Subtítulo (opcional)</label>
            <input
              type="text"
              value={heroSubtitle}
              onChange={(e) => setHeroSubtitle(e.target.value)}
              placeholder="Ej: Hasta agotar existencias"
              className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm"
            />
          </div>
        </div>

        {mode === 'edit' ? (
          <CampaignHeroMediaManager campaignId={props.campaign.id} heroMedia={props.heroMedia} />
        ) : (
          <p className="text-xs text-gray-400 mt-4">
            Las imágenes/videos del Hero se suben después de guardar, desde la tarjeta de la campaña.
          </p>
        )}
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
