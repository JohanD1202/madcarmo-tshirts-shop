'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { X } from 'lucide-react'
import type { Category, Tag, Gender } from '@/types/database'
import type { PromotionTargetView } from '@/lib/services/promotions_service'
import {
  applyPromotionToTshirtAction,
  applyPromotionToComboAction,
  applyPromotionToCategoriesAction,
  applyPromotionToTagsAction,
  applyPromotionToGendersAction,
  removePromotionTargetAction,
} from '@/lib/actions/admin_promotions_actions'
import ChipMultiSelect from '@/components/ui/ChipMultiSelect'
import ConfirmDialog from './ConfirmDialog'
import FormAlert from './FormAlert'

type PickerType = 'category' | 'tag' | 'tshirt' | 'gender' | 'combo'

type PromotionTargetPickerBaseProps = {
  targets: PromotionTargetView[]
  categories: Category[]
  tags: Tag[]
  tshirts: { id: string; name: string }[]
  genders: Gender[]
  // Combos recibe únicamente targeting directo (sin herencia por
  // colección/etiqueta/género, ver
  // 20260830010000_combo_promotion_targets.sql) — mismo picker de "un solo
  // producto a la vez" que ya usa 'tshirt'.
  combos: { id: string; name: string }[]
}

// Modo 'live': promoción ya existe (usado en el listado de promociones,
// siempre visible por cada promoción ya creada) — cada "Aplicar"/"Quitar"
// persiste de inmediato vía server action + router.refresh().
//
// Modo 'staged': promoción todavía no existe (usado dentro del formulario
// de "Crear promoción", ver PromotionForm) — no hay promotionId todavía,
// así que "Aplicar"/"Quitar" solo actualizan el estado local del
// formulario (onAdd/onRemove); PromotionForm aplica esas selecciones de
// verdad justo después de crear la promoción, reutilizando las mismas
// server actions que el modo 'live'.
type PromotionTargetPickerProps =
  | (PromotionTargetPickerBaseProps & { mode: 'live'; promotionId: string })
  | (PromotionTargetPickerBaseProps & {
      mode: 'staged'
      onAdd: (targets: { type: PickerType; refId: string; name: string }[]) => void
      onRemove: (targetId: string) => void
    })

export default function PromotionTargetPicker(props: PromotionTargetPickerProps) {
  const { targets, categories, tags, tshirts, genders, combos } = props
  const router = useRouter()
  const [picker, setPicker] = useState<PickerType | null>(null)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [confirmApply, setConfirmApply] = useState(false)
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null)
  const [state, setState] = useState<{ error?: string; success?: string }>({})
  const [isPending, startTransition] = useTransition()

  const appliedCategoryIds = targets.filter((t) => t.type === 'category').map((t) => t.refId)
  const appliedTagIds = targets.filter((t) => t.type === 'tag').map((t) => t.refId)
  const appliedGenderIds = targets.filter((t) => t.type === 'gender').map((t) => t.refId)

  const availableCategories = categories.filter((c) => !appliedCategoryIds.includes(c.id))
  const availableTags = tags.filter((t) => !appliedTagIds.includes(t.id))
  const availableGenders = genders.filter((g) => !appliedGenderIds.includes(g.id))

  const selectedNames =
    picker === 'category'
      ? categories.filter((c) => selectedIds.includes(c.id)).map((c) => c.name)
      : picker === 'tag'
        ? tags.filter((t) => selectedIds.includes(t.id)).map((t) => t.name)
        : picker === 'gender'
          ? genders.filter((g) => selectedIds.includes(g.id)).map((g) => g.name)
          : picker === 'combo'
            ? combos.filter((c) => selectedIds.includes(c.id)).map((c) => c.name)
            : tshirts.filter((t) => selectedIds.includes(t.id)).map((t) => t.name)

  function handleApply() {
    if (!picker || selectedIds.length === 0) return

    if (props.mode === 'staged') {
      const source =
        picker === 'category' ? categories : picker === 'tag' ? tags : picker === 'gender' ? genders : picker === 'combo' ? combos : tshirts
      const entries = selectedIds.map((id) => {
        const match = source.find((item) => item.id === id)
        return { type: picker, refId: id, name: match?.name ?? '' }
      })
      props.onAdd(entries)
      setConfirmApply(false)
      setPicker(null)
      setSelectedIds([])
      return
    }

    const promotionId = props.promotionId

    startTransition(async () => {
      const result =
        picker === 'category'
          ? await applyPromotionToCategoriesAction(promotionId, selectedIds)
          : picker === 'tag'
            ? await applyPromotionToTagsAction(promotionId, selectedIds)
            : picker === 'gender'
              ? await applyPromotionToGendersAction(promotionId, selectedIds)
              : picker === 'combo'
                ? await applyPromotionToComboAction(promotionId, selectedIds[0])
                : await applyPromotionToTshirtAction(promotionId, selectedIds[0])

      setConfirmApply(false)

      if (result.error) {
        setState({ error: result.error })
        return
      }

      setState({ success: 'Promoción aplicada' })
      setPicker(null)
      setSelectedIds([])
      router.refresh()
    })
  }

  function handleRemove() {
    if (!confirmRemoveId) return

    if (props.mode === 'staged') {
      props.onRemove(confirmRemoveId)
      setConfirmRemoveId(null)
      return
    }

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

  const pending = props.mode === 'live' && isPending

  return (
    <div className="mt-4 border-t dark:border-gray-800 pt-4">
      <FormAlert error={state.error} success={state.success} />

      <p className="text-sm font-semibold mb-3">Aplicado a:</p>

      {targets.length === 0 ? (
        <p className="text-sm text-gray-700 dark:text-gray-400 mb-4">Todavía no se ha aplicado a ninguna camiseta, combo, colección, etiqueta ni género</p>
      ) : (
        <ul className="flex flex-col gap-2 mb-4">
          {targets.map((target) => (
            <li key={target.id} className="flex items-center justify-between text-sm bg-gray-50 dark:bg-gray-800 rounded-lg px-3 py-2">
              <span>
                <span className="text-gray-400 dark:text-gray-500 mr-2">
                  {target.type === 'category'
                    ? 'Colección'
                    : target.type === 'tag'
                      ? 'Etiqueta'
                      : target.type === 'gender'
                        ? 'Género'
                        : target.type === 'combo'
                          ? 'Combo'
                          : 'Camiseta'}
                </span>
                {target.name}
              </span>
              <button
                type="button"
                onClick={() => setConfirmRemoveId(target.id)}
                className="text-gray-400 dark:text-gray-500 hover:text-red-600 dark:hover:text-red-500 transition"
                aria-label={`Quitar ${target.name}`}
              >
                <X size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}

      {picker ? (
        <div className="flex flex-col gap-3">
          {picker === 'tshirt' || picker === 'combo' ? (
            <select
              value={selectedIds[0] ?? ''}
              onChange={(e) => setSelectedIds(e.target.value ? [e.target.value] : [])}
              className="flex-1 border rounded-lg px-4 py-2 outline-none focus:ring-2 focus:ring-black text-sm bg-white dark:bg-gray-900 dark:border-gray-700 dark:text-gray-100 dark:focus:ring-gray-400"
            >
              <option value="">{picker === 'combo' ? 'Selecciona un combo...' : 'Selecciona una camiseta...'}</option>
              {(picker === 'combo' ? combos : tshirts).map((item) => (
                <option key={item.id} value={item.id}>{item.name}</option>
              ))}
            </select>
          ) : (
            (() => {
              const options = picker === 'category' ? availableCategories : picker === 'tag' ? availableTags : availableGenders
              const emptyLabel =
                picker === 'category'
                  ? 'Todas las colecciones ya tienen esta promoción aplicada.'
                  : picker === 'tag'
                    ? 'Todas las etiquetas ya tienen esta promoción aplicada.'
                    : 'Todos los géneros ya tienen esta promoción aplicada.'
              return options.length === 0 ? (
                <p className="text-sm text-gray-400 dark:text-gray-500">{emptyLabel}</p>
              ) : (
                <ChipMultiSelect
                  options={options.map((item) => ({ id: item.id, label: item.name }))}
                  selectedIds={selectedIds}
                  onChange={setSelectedIds}
                />
              )
            })()
          )}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={selectedIds.length === 0}
              onClick={() => setConfirmApply(true)}
              className="bg-black text-white px-4 py-2 rounded-lg text-sm hover:bg-gray-800 transition disabled:opacity-50"
            >
              Aplicar
            </button>
            <button
              type="button"
              onClick={() => { setPicker(null); setSelectedIds([]) }}
              className="border dark:border-gray-700 px-4 py-2 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-800 transition"
            >
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => setPicker('category')}
            className="text-sm border dark:border-gray-700 rounded-lg px-3 py-2 hover:border-black dark:hover:border-gray-400 transition"
          >
            Aplicar a colección
          </button>
          <button
            type="button"
            onClick={() => setPicker('tag')}
            className="text-sm border dark:border-gray-700 rounded-lg px-3 py-2 hover:border-black dark:hover:border-gray-400 transition"
          >
            Aplicar a etiqueta
          </button>
          <button
            type="button"
            onClick={() => setPicker('gender')}
            className="text-sm border dark:border-gray-700 rounded-lg px-3 py-2 hover:border-black dark:hover:border-gray-400 transition"
          >
            Aplicar a género
          </button>
          <button
            type="button"
            onClick={() => setPicker('tshirt')}
            className="text-sm border dark:border-gray-700 rounded-lg px-3 py-2 hover:border-black dark:hover:border-gray-400 transition"
          >
            Aplicar a producto
          </button>
          <button
            type="button"
            onClick={() => setPicker('combo')}
            className="text-sm border dark:border-gray-700 rounded-lg px-3 py-2 hover:border-black dark:hover:border-gray-400 transition"
          >
            Aplicar a combo
          </button>
        </div>
      )}

      <ConfirmDialog
        open={confirmApply}
        title="Aplicar promoción"
        description={selectedNames.length > 0 ? `Se aplicará esta promoción a "${selectedNames.join('", "')}".` : undefined}
        confirmLabel="Aplicar"
        pending={pending}
        onCancel={() => setConfirmApply(false)}
        onConfirm={handleApply}
      />

      <ConfirmDialog
        open={confirmRemoveId !== null}
        title="Quitar promoción"
        description="Esta acción no se puede deshacer."
        confirmLabel="Quitar"
        danger
        pending={pending}
        onCancel={() => setConfirmRemoveId(null)}
        onConfirm={handleRemove}
      />
    </div>
  )
}
