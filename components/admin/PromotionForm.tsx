'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { Campaign, Category, Gender, Promotion, PromotionDiscountType, Tag } from '@/types/database'
import type { PromotionTargetView } from '@/lib/services/promotions_service'
import {
  createPromotionAction,
  updatePromotionAction,
  applyPromotionToTshirtAction,
  applyPromotionToCapAction,
  applyPromotionToComboAction,
  applyPromotionToCategoriesAction,
  applyPromotionToTagsAction,
  applyPromotionToGendersAction,
  removePromotionTargetAction,
  setPromotionApplyAllFlagsAction,
} from '@/lib/actions/admin_promotions_actions'
import PromotionTargetPicker from './PromotionTargetPicker'
import PromotionProductReferencePicker, { type PromotionProductRef } from './PromotionProductReferencePicker'
import FormAlert from './FormAlert'
import { isoToBogotaDatetimeLocal } from '@/lib/utils/bogota_time'

const DISCOUNT_TYPE_OPTIONS: { value: PromotionDiscountType; label: string }[] = [
  { value: 'percentage', label: 'Porcentaje (%)' },
  { value: 'fixed_amount', label: 'Monto fijo ($)' },
  { value: 'free_shipping', label: 'Envío gratis' },
]

type TargetPickerData = {
  categories: Category[]
  tags: Tag[]
  genders: Gender[]
}

type PromotionFormProps =
  | ({ mode: 'create'; campaigns: Campaign[]; onDone: () => void } & TargetPickerData)
  | ({
      mode: 'edit'
      promotion: Promotion
      campaigns: Campaign[]
      // Objetivos y banderas "todas" ya guardados de esta promoción —
      // semilla del editor staged (se reconcilian recién al pulsar "Guardar",
      // ver punto 18-19 de la tarea).
      initialTargets: PromotionTargetView[]
      onDone: () => void
    } & TargetPickerData)

// Filtra los objetivos ya guardados de tipo camiseta/gorra/combo al shape
// que espera PromotionProductReferencePicker.
function toProductRefs(targets: PromotionTargetView[], type: 'tshirt' | 'cap' | 'combo'): PromotionProductRef[] {
  return targets
    .filter((t) => t.type === type)
    .map((t) => ({ refId: t.refId, name: t.name, reference: t.reference ?? '' }))
}

export default function PromotionForm(props: PromotionFormProps) {
  const { mode, campaigns, onDone } = props
  const initial = mode === 'edit' ? props.promotion : null
  const initialTargets = mode === 'edit' ? props.initialTargets : []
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

  // Objetivos colección/etiqueta/género en edición temporal. En modo 'edit'
  // arranca con los ya guardados (conservando su id real de
  // promotion_products para poder diffear al guardar); las adiciones nuevas
  // llevan un id sintético `${type}-${refId}`.
  const [stagedTargets, setStagedTargets] = useState<PromotionTargetView[]>(
    initialTargets.filter((t) => t.type === 'category' || t.type === 'tag' || t.type === 'gender')
  )
  const [stagedTshirts, setStagedTshirts] = useState<PromotionProductRef[]>(toProductRefs(initialTargets, 'tshirt'))
  const [stagedCaps, setStagedCaps] = useState<PromotionProductRef[]>(toProductRefs(initialTargets, 'cap'))
  const [stagedCombos, setStagedCombos] = useState<PromotionProductRef[]>(toProductRefs(initialTargets, 'combo'))
  const [allTshirts, setAllTshirts] = useState(Boolean(initial?.applies_to_all_tshirts))
  const [allCaps, setAllCaps] = useState(Boolean(initial?.applies_to_all_caps))
  const [allCombos, setAllCombos] = useState(Boolean(initial?.applies_to_all_combos))

  const discountValueNumber = Number.isFinite(Number(discountValue)) ? Number(discountValue) : 0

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

  function handleStagedAdd(entries: { type: 'category' | 'tag' | 'gender'; refId: string; name: string }[]) {
    setStagedTargets((prev) => {
      const existing = new Set(prev.map((t) => `${t.type}-${t.refId}`))
      const additions = entries
        .filter((e) => !existing.has(`${e.type}-${e.refId}`))
        .map((e) => ({ id: `${e.type}-${e.refId}`, type: e.type, refId: e.refId, name: e.name }))
      return [...prev, ...additions]
    })
  }

  function handleStagedRemove(targetId: string) {
    setStagedTargets((prev) => prev.filter((t) => t.id !== targetId))
  }

  const productRefSetters = {
    tshirt: setStagedTshirts,
    cap: setStagedCaps,
    combo: setStagedCombos,
  } as const

  function addProductRef(type: 'tshirt' | 'cap' | 'combo', item: PromotionProductRef) {
    productRefSetters[type]((prev) => (prev.some((p) => p.refId === item.refId) ? prev : [...prev, item]))
  }

  function removeProductRef(type: 'tshirt' | 'cap' | 'combo', refId: string) {
    productRefSetters[type]((prev) => prev.filter((p) => p.refId !== refId))
  }

  // "Aplica TODO lo staged a una promoción recién creada" (modo create): no
  // hay estado previo, así que se insertan todos los objetivos + banderas.
  async function applyStagedTargets(promotionId: string): Promise<string | null> {
    const categoryIds = stagedTargets.filter((t) => t.type === 'category').map((t) => t.refId)
    const tagIds = stagedTargets.filter((t) => t.type === 'tag').map((t) => t.refId)
    const genderIds = stagedTargets.filter((t) => t.type === 'gender').map((t) => t.refId)

    // Banderas primero: activar "todas" vacía la selección manual de ese
    // tipo, así que los refs manuales solo se aplican si la bandera está off.
    const flagResult = await setPromotionApplyAllFlagsAction(promotionId, { allTshirts, allCaps, allCombos })
    if (flagResult.error) return flagResult.error

    const results = await Promise.all([
      categoryIds.length ? applyPromotionToCategoriesAction(promotionId, categoryIds) : Promise.resolve({}),
      tagIds.length ? applyPromotionToTagsAction(promotionId, tagIds) : Promise.resolve({}),
      genderIds.length ? applyPromotionToGendersAction(promotionId, genderIds) : Promise.resolve({}),
      ...(allCombos ? [] : stagedCombos.map((c) => applyPromotionToComboAction(promotionId, c.refId))),
      ...(allTshirts ? [] : stagedTshirts.map((t) => applyPromotionToTshirtAction(promotionId, t.refId))),
      ...(allCaps ? [] : stagedCaps.map((c) => applyPromotionToCapAction(promotionId, c.refId))),
    ])

    const failed = results.find((r): r is { error: string } => 'error' in r && Boolean(r.error))
    return failed?.error ?? null
  }

  // Reconcilia el estado staged contra lo ya guardado (modo edit): quita lo
  // eliminado, agrega lo nuevo, y ajusta las banderas "todas".
  async function reconcileTargets(promotionId: string): Promise<string | null> {
    const flagResult = await setPromotionApplyAllFlagsAction(promotionId, { allTshirts, allCaps, allCombos })
    if (flagResult.error) return flagResult.error

    const ops: Promise<{ error?: string }>[] = []

    // Colección / etiqueta / género: diff por type+refId.
    const stagedKeys = new Set(stagedTargets.map((t) => `${t.type}-${t.refId}`))
    for (const orig of initialTargets) {
      if (orig.type !== 'category' && orig.type !== 'tag' && orig.type !== 'gender') continue
      if (!stagedKeys.has(`${orig.type}-${orig.refId}`)) ops.push(removePromotionTargetAction(orig.id))
    }
    const origKeys = new Set(
      initialTargets
        .filter((t) => t.type === 'category' || t.type === 'tag' || t.type === 'gender')
        .map((t) => `${t.type}-${t.refId}`)
    )
    for (const t of stagedTargets) {
      if (origKeys.has(`${t.type}-${t.refId}`)) continue
      if (t.type === 'category') ops.push(applyPromotionToCategoriesAction(promotionId, [t.refId]))
      else if (t.type === 'tag') ops.push(applyPromotionToTagsAction(promotionId, [t.refId]))
      else if (t.type === 'gender') ops.push(applyPromotionToGendersAction(promotionId, [t.refId]))
    }

    // Camisetas / gorras / combos: diff de referencias por refId. Si la
    // bandera "todas" del tipo quedó activa, setPromotionApplyAllFlags ya
    // borró la selección manual — no se reconcilia.
    const reconcileRefs = (
      type: 'tshirt' | 'cap' | 'combo',
      staged: PromotionProductRef[],
      apply: (id: string) => Promise<{ error?: string }>
    ) => {
      const orig = initialTargets.filter((t) => t.type === type)
      const stagedIds = new Set(staged.map((s) => s.refId))
      for (const o of orig) if (!stagedIds.has(o.refId)) ops.push(removePromotionTargetAction(o.id))
      const origIds = new Set(orig.map((o) => o.refId))
      for (const s of staged) if (!origIds.has(s.refId)) ops.push(apply(s.refId))
    }

    if (!allTshirts) reconcileRefs('tshirt', stagedTshirts, (id) => applyPromotionToTshirtAction(promotionId, id))
    if (!allCaps) reconcileRefs('cap', stagedCaps, (id) => applyPromotionToCapAction(promotionId, id))
    if (!allCombos) reconcileRefs('combo', stagedCombos, (id) => applyPromotionToComboAction(promotionId, id))

    const results = await Promise.all(ops)
    const failed = results.find((r) => Boolean(r.error))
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
      if (result.error) {
        setState(result)
        return
      }

      const reconcileError = await reconcileTargets(initial!.id)
      if (reconcileError) {
        setState({ error: `Cambios guardados, pero hubo un error al actualizar la aplicación: ${reconcileError}` })
        router.refresh()
        return
      }

      setState(result)
      router.refresh()
      onDone()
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

      <div className="border-t dark:border-gray-800 pt-5 flex flex-col gap-6">
        <p className="text-sm font-semibold">Aplicado a</p>

        <PromotionTargetPicker
          mode="staged"
          targets={stagedTargets}
          categories={props.categories}
          tags={props.tags}
          genders={props.genders}
          onAdd={handleStagedAdd}
          onRemove={handleStagedRemove}
        />

        <div>
          <p className="text-sm font-medium mb-2">Aplicar a Camiseta</p>
          <PromotionProductReferencePicker
            productType="tshirt"
            selected={stagedTshirts}
            allSelected={allTshirts}
            onAdd={(item) => addProductRef('tshirt', item)}
            onRemove={(refId) => removeProductRef('tshirt', refId)}
            onToggleAll={setAllTshirts}
            discountType={discountType}
            discountValue={discountValueNumber}
            currentPromotionId={mode === 'edit' ? initial!.id : undefined}
          />
        </div>

        <div>
          <p className="text-sm font-medium mb-2">Aplicar a Gorra</p>
          <PromotionProductReferencePicker
            productType="cap"
            selected={stagedCaps}
            allSelected={allCaps}
            onAdd={(item) => addProductRef('cap', item)}
            onRemove={(refId) => removeProductRef('cap', refId)}
            onToggleAll={setAllCaps}
            discountType={discountType}
            discountValue={discountValueNumber}
            currentPromotionId={mode === 'edit' ? initial!.id : undefined}
          />
        </div>

        <div>
          <p className="text-sm font-medium mb-2">Aplicar a Combo</p>
          <PromotionProductReferencePicker
            productType="combo"
            selected={stagedCombos}
            allSelected={allCombos}
            onAdd={(item) => addProductRef('combo', item)}
            onRemove={(refId) => removeProductRef('combo', refId)}
            onToggleAll={setAllCombos}
            discountType={discountType}
            discountValue={discountValueNumber}
            currentPromotionId={mode === 'edit' ? initial!.id : undefined}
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
          className="border dark:border-gray-700 px-5 py-3 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 transition text-sm disabled:opacity-50"
        >
          Cancelar
        </button>
      </div>
    </form>
  )
}
