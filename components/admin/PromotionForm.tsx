'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { Campaign, Category, Gender, Promotion, PromotionDiscountType, Tag } from '@/types/database'
import type { PromotionTargetView } from '@/lib/services/promotions_service'
import {
  createPromotionAction,
  updatePromotionAction,
  applyPromotionToTshirtAction,
  applyPromotionToComboAction,
  applyPromotionToCategoriesAction,
  applyPromotionToTagsAction,
  applyPromotionToGendersAction,
} from '@/lib/actions/admin_promotions_actions'
import PromotionTargetPicker from './PromotionTargetPicker'
import FormAlert from './FormAlert'
import { isoToBogotaDatetimeLocal } from '@/lib/utils/bogota_time'

const DISCOUNT_TYPE_OPTIONS: { value: PromotionDiscountType; label: string }[] = [
  { value: 'percentage', label: 'Porcentaje (%)' },
  { value: 'fixed_amount', label: 'Monto fijo ($)' },
  { value: 'free_shipping', label: 'Envío gratis' },
]

type PromotionFormProps =
  | {
      mode: 'create'
      campaigns: Campaign[]
      categories: Category[]
      tags: Tag[]
      tshirts: { id: string; name: string }[]
      genders: Gender[]
      combos: { id: string; name: string }[]
      onDone: () => void
    }
  | { mode: 'edit'; promotion: Promotion; campaigns: Campaign[]; onDone: () => void }

export default function PromotionForm(props: PromotionFormProps) {
  const { mode, campaigns, onDone } = props
  const initial = mode === 'edit' ? props.promotion : null
  const router = useRouter()

  const [name, setName] = useState(initial?.name ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [discountType, setDiscountType] = useState<PromotionDiscountType>(initial?.discount_type ?? 'percentage')
  const [discountValue, setDiscountValue] = useState(initial ? String(initial.discount_value) : '')
  const [startsAt, setStartsAt] = useState(isoToBogotaDatetimeLocal(initial?.starts_at ?? null))
  const [endsAt, setEndsAt] = useState(isoToBogotaDatetimeLocal(initial?.ends_at ?? null))
  const [campaignId, setCampaignId] = useState(initial?.campaign_id ?? '')

  // "Usar el horario de la campaña": mientras está marcado, starts_at/ends_at
  // quedan vinculados a las fechas de la campaña elegida y se persisten en
  // promotions.use_campaign_schedule — ver syncPromotionsToCampaignSchedule
  // en promotions_service.ts, que re-sincroniza automáticamente estas
  // fechas cuando se edita la campaña. originalDates guarda lo que había
  // ANTES de marcar el checkbox EN ESTA SESIÓN de edición (que puede ser
  // vacío) para poder restaurarlo exactamente si se desmarca — ver
  // handleToggleUseCampaignSchedule/handleCampaignChange. Si la promoción
  // ya venía sincronizada desde la base de datos (originalDates sigue null
  // porque nunca se marcó el checkbox en esta sesión), desmarcarla
  // simplemente conserva las fechas actuales como fechas propias — nunca se
  // "restaura" un estado previo que no se guardó.
  //
  // Se normaliza con `campaign_id`: una promoción sin campaña nunca debe
  // arrancar con el checkbox marcado (puede pasar si su campaña fue
  // eliminada — ver clearCampaignScheduleForCampaign).
  const [useCampaignSchedule, setUseCampaignSchedule] = useState(
    Boolean(initial?.use_campaign_schedule) && Boolean(initial?.campaign_id)
  )
  const [originalDates, setOriginalDates] = useState<{ startsAt: string; endsAt: string } | null>(null)

  const [stagedTargets, setStagedTargets] = useState<PromotionTargetView[]>([])

  const [state, setState] = useState<{ error?: string; success?: string }>({})
  const [isPending, startTransition] = useTransition()

  const selectedCampaign = campaigns.find((c) => c.id === campaignId) ?? null

  function handleCampaignChange(newCampaignId: string) {
    setCampaignId(newCampaignId)

    if (!useCampaignSchedule) return

    const campaign = campaigns.find((c) => c.id === newCampaignId)
    if (campaign && campaign.campaign_type !== 'normal') {
      setStartsAt(isoToBogotaDatetimeLocal(campaign.starts_at))
      setEndsAt(isoToBogotaDatetimeLocal(campaign.ends_at))
      return
    }

    // Se quitó la campaña (o ya no existe), o se cambió a "Normal" (sin
    // fechas propias, ver el checkbox deshabilitado más abajo) mientras el
    // checkbox estaba marcado: vuelve a un estado seguro, restaurando las
    // fechas previas.
    setUseCampaignSchedule(false)
    if (originalDates) {
      setStartsAt(originalDates.startsAt)
      setEndsAt(originalDates.endsAt)
    }
    setOriginalDates(null)
  }

  function handleToggleUseCampaignSchedule(checked: boolean) {
    if (checked) {
      if (!selectedCampaign || selectedCampaign.campaign_type === 'normal') return
      setOriginalDates({ startsAt, endsAt })
      setStartsAt(isoToBogotaDatetimeLocal(selectedCampaign.starts_at))
      setEndsAt(isoToBogotaDatetimeLocal(selectedCampaign.ends_at))
      setUseCampaignSchedule(true)
      return
    }

    if (originalDates) {
      setStartsAt(originalDates.startsAt)
      setEndsAt(originalDates.endsAt)
    }
    setOriginalDates(null)
    setUseCampaignSchedule(false)
  }

  function handleStagedAdd(entries: { type: 'category' | 'tag' | 'tshirt' | 'gender' | 'combo'; refId: string; name: string }[]) {
    setStagedTargets((prev) => {
      const existingIds = new Set(prev.map((t) => t.id))
      const additions = entries
        .map((e) => ({ id: `${e.type}-${e.refId}`, type: e.type, refId: e.refId, name: e.name }))
        .filter((t) => !existingIds.has(t.id))
      return [...prev, ...additions]
    })
  }

  function handleStagedRemove(targetId: string) {
    setStagedTargets((prev) => prev.filter((t) => t.id !== targetId))
  }

  async function applyStagedTargets(promotionId: string): Promise<string | null> {
    const categoryIds = stagedTargets.filter((t) => t.type === 'category').map((t) => t.refId)
    const tagIds = stagedTargets.filter((t) => t.type === 'tag').map((t) => t.refId)
    const genderIds = stagedTargets.filter((t) => t.type === 'gender').map((t) => t.refId)
    const tshirtIds = stagedTargets.filter((t) => t.type === 'tshirt').map((t) => t.refId)
    const comboIds = stagedTargets.filter((t) => t.type === 'combo').map((t) => t.refId)

    const results = await Promise.all([
      categoryIds.length ? applyPromotionToCategoriesAction(promotionId, categoryIds) : Promise.resolve({}),
      tagIds.length ? applyPromotionToTagsAction(promotionId, tagIds) : Promise.resolve({}),
      genderIds.length ? applyPromotionToGendersAction(promotionId, genderIds) : Promise.resolve({}),
      ...tshirtIds.map((tshirtId) => applyPromotionToTshirtAction(promotionId, tshirtId)),
      ...comboIds.map((comboId) => applyPromotionToComboAction(promotionId, comboId)),
    ])

    const failed = results.find((r): r is { error: string } => 'error' in r && Boolean(r.error))
    return failed?.error ?? null
  }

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
    formData.set('use_campaign_schedule', useCampaignSchedule ? 'true' : 'false')

    if (mode === 'create') {
      startTransition(async () => {
        const result = await createPromotionAction({}, formData)
        if (result.error || !result.id) {
          setState(result)
          return
        }

        const applyError = await applyStagedTargets(result.id)
        if (applyError) {
          setState({ error: `Promoción creada, pero hubo un error al aplicar algunos objetivos: ${applyError}` })
          router.refresh()
          return
        }

        setState(result)
        router.refresh()
        onDone()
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
    <form onSubmit={handleSubmit} className="bg-white dark:bg-gray-900 dark:border-gray-800 rounded-2xl border p-6 flex flex-col gap-5">
      <FormAlert error={state.error} success={state.success} />

      <div>
        <label className="block text-sm font-medium mb-2">Nombre</label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ej: Black Friday"
          className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm bg-white dark:bg-gray-900 dark:border-gray-700 dark:text-gray-100 dark:focus:ring-gray-400"
        />
      </div>

      <div>
        <label className="block text-sm font-medium mb-2">Descripción</label>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={2}
          placeholder="Opcional"
          className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm resize-none bg-white dark:bg-gray-900 dark:border-gray-700 dark:text-gray-100 dark:focus:ring-gray-400"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <div>
          <label className="block text-sm font-medium mb-2">Tipo de descuento</label>
          <select
            value={discountType}
            onChange={(e) => setDiscountType(e.target.value as PromotionDiscountType)}
            className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm bg-white dark:bg-gray-900 dark:border-gray-700 dark:text-gray-100 dark:focus:ring-gray-400"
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
            className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm bg-white dark:bg-gray-900 dark:border-gray-700 dark:text-gray-100 dark:focus:ring-gray-400 disabled:bg-gray-50 dark:disabled:bg-gray-800 disabled:text-gray-400 dark:disabled:text-gray-500"
          />
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium mb-2">Campaña (opcional)</label>
        <select
          value={campaignId}
          onChange={(e) => handleCampaignChange(e.target.value)}
          className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm bg-white dark:bg-gray-900 dark:border-gray-700 dark:text-gray-100 dark:focus:ring-gray-400"
        >
          <option value="">Sin campaña</option>
          {campaigns.map((campaign) => (
            <option key={campaign.id} value={campaign.id}>{campaign.name}</option>
          ))}
        </select>
      </div>

      <label className={`flex items-center gap-2 text-sm ${selectedCampaign ? 'text-black dark:text-gray-100' : 'text-gray-400 dark:text-gray-500'}`}>
        <input
          type="checkbox"
          checked={useCampaignSchedule}
          disabled={!selectedCampaign || selectedCampaign.campaign_type === 'normal'}
          onChange={(e) => handleToggleUseCampaignSchedule(e.target.checked)}
          className="disabled:cursor-not-allowed"
        />
        Usar el horario de la campaña
      </label>
      {selectedCampaign?.campaign_type === 'normal' && (
        <p className="text-xs text-gray-700 dark:text-gray-400 -mt-3">La campaña Normal no tiene fechas propias (es permanente), así que no tiene horario para sincronizar.</p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <div>
          <label className="block text-sm font-medium mb-2">Inicia (opcional)</label>
          <input
            type="datetime-local"
            value={startsAt}
            onChange={(e) => setStartsAt(e.target.value)}
            disabled={useCampaignSchedule}
            className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm bg-white dark:bg-gray-900 dark:border-gray-700 dark:text-gray-100 dark:focus:ring-gray-400 disabled:bg-gray-50 dark:disabled:bg-gray-800 disabled:text-gray-400 dark:disabled:text-gray-500"
          />
        </div>
        <div>
          <label className="block text-sm font-medium mb-2">Termina (opcional)</label>
          <input
            type="datetime-local"
            value={endsAt}
            onChange={(e) => setEndsAt(e.target.value)}
            disabled={useCampaignSchedule}
            className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm bg-white dark:bg-gray-900 dark:border-gray-700 dark:text-gray-100 dark:focus:ring-gray-400 disabled:bg-gray-50 dark:disabled:bg-gray-800 disabled:text-gray-400 dark:disabled:text-gray-500"
          />
        </div>
      </div>

      {mode === 'create' && (
        <p className="text-sm text-gray-700 dark:text-gray-400">
          Si dejas las fechas opcionales, la promoción comienza desde este momento y no caducará hasta que la inactives o elimines
        </p>
      )}

      {mode === 'create' && (
        <PromotionTargetPicker
          mode="staged"
          targets={stagedTargets}
          categories={props.categories}
          tags={props.tags}
          tshirts={props.tshirts}
          genders={props.genders}
          combos={props.combos}
          onAdd={handleStagedAdd}
          onRemove={handleStagedRemove}
        />
      )}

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
          className="border dark:border-gray-700 px-5 py-3 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 transition text-sm disabled:opacity-50"
        >
          Cancelar
        </button>
      </div>
    </form>
  )
}
