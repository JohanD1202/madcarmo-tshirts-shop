'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { Cap, Gender } from '@/types/database'
import { useToast } from '@/contexts/ToastContext'
import ChipMultiSelect from '@/components/ui/ChipMultiSelect'
import { bulkUpdateCapsAction } from '@/lib/actions/admin_caps_bulk_edit_actions'
import type { BulkEditCapItemInput } from '@/lib/actions/admin_caps_bulk_edit_types'
import { clearBulkCapEditDraft, loadBulkCapEditDraft, saveBulkCapEditDraft } from '@/lib/admin/bulk_cap_edit_draft_storage'
import BulkEditCapCard, { type BulkEditCapDraft } from './BulkEditCapCard'
import FormAlert from './FormAlert'

type BulkEditCapFormProps = {
  caps: Cap[]
  genders: Gender[]
  returnTo: string
}

function draftFromCap(cap: Cap): BulkEditCapDraft {
  return { name: cap.name, description: cap.description ?? '', price: String(cap.price), genderId: cap.gender_id }
}

// Orquestador de "Edición Masiva de Gorras": pantalla nueva y distinta de
// Carga Masiva, solo para editar/eliminar gorras YA EXISTENTES seleccionadas
// desde el Dashboard (ver BulkCapActionsBar en CapList.tsx). A diferencia de
// BulkEditForm (camisetas), sin "Configuración global" con toggles
// enabled/value por campo ni TshirtFieldOverridesPanel: cada tarjeta
// (BulkEditCapCard) ya trae el valor real de la gorra precargado y
// editable directamente — el atajo "Aplicar a todas" de acá arriba solo
// sobrescribe el draft en memoria de cada tarjeta una vez, sin quedar
// "vinculado" (misma idea que BulkCapForm, ver ese componente). El CRUD
// individual (CapForm) sigue existiendo sin cambios.
export default function BulkEditCapForm({ caps, genders, returnTo }: BulkEditCapFormProps) {
  const router = useRouter()
  const { showToast } = useToast()

  const [drafts, setDrafts] = useState<Record<string, BulkEditCapDraft>>(() =>
    Object.fromEntries(caps.map((cap) => [cap.id, draftFromCap(cap)]))
  )
  const [applyPrice, setApplyPrice] = useState('')
  const [applyGenderIds, setApplyGenderIds] = useState<string[]>([])
  const [state, setState] = useState<{ error?: string; success?: string }>({})
  const [isPending, startTransition] = useTransition()

  const idsKey = useMemo(() => caps.map((cap) => cap.id).slice().sort().join(','), [caps])

  useEffect(() => {
    const draft = loadBulkCapEditDraft()
    if (!draft || draft.idsKey !== idsKey) return
    /* eslint-disable react-hooks/set-state-in-effect -- hidratación única de
       un borrador externo (localStorage) al montar, no una sincronización
       derivada de props/estado. */
    setDrafts(draft.drafts)
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [idsKey])

  useEffect(() => {
    const timer = setTimeout(() => saveBulkCapEditDraft({ idsKey, drafts }), 400)
    return () => clearTimeout(timer)
  }, [idsKey, drafts])

  function handleDraftChange(capId: string, next: BulkEditCapDraft) {
    setDrafts((prev) => ({ ...prev, [capId]: next }))
  }

  function handleApplyToAll() {
    const genderId = applyGenderIds[0] ?? ''
    setDrafts((prev) =>
      Object.fromEntries(
        Object.entries(prev).map(([id, draft]) => [
          id,
          { ...draft, price: applyPrice || draft.price, genderId: genderId || draft.genderId },
        ])
      )
    )
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setState({})

    for (const cap of caps) {
      const draft = drafts[cap.id]
      if (!draft?.name.trim()) return setState({ error: `${cap.name}: el nombre es requerido` })
      const priceNumber = Number(draft.price)
      if (!draft.price || Number.isNaN(priceNumber) || priceNumber <= 0) {
        return setState({ error: `${cap.name}: el precio debe ser un número mayor a 0` })
      }
      if (!draft.genderId) return setState({ error: `${cap.name}: selecciona un género` })
    }

    startTransition(async () => {
      const result = await bulkUpdateCapsAction({
        items: caps.map((cap) => {
          const draft = drafts[cap.id]
          const item: BulkEditCapItemInput = { capId: cap.id }

          const trimmedName = draft.name.trim()
          const trimmedDescription = draft.description.trim()
          const priceNumber = Number(draft.price)

          if (trimmedName !== cap.name) item.name = trimmedName
          if (trimmedDescription !== (cap.description ?? '')) item.description = trimmedDescription
          if (priceNumber !== cap.price) item.price = priceNumber
          if (draft.genderId !== cap.gender_id) item.genderId = draft.genderId

          return item
        }),
      })

      if (result.error) return setState({ error: result.error })

      clearBulkCapEditDraft()
      showToast(result.success ?? 'Gorras actualizadas')
      router.push(returnTo || '/admin/gorras')
    })
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-8 pb-4">
      <FormAlert error={state.error} success={state.success} />

      <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-6">
        <h2 className="font-semibold mb-1">Aplicar a todas</h2>
        <p className="text-xs text-gray-400 dark:text-gray-500 mb-4">
          Sobrescribe precio y/o género en las {caps.length} gorras seleccionadas. Cada una sigue siendo editable
          individualmente después.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
          <div>
            <label className="block text-xs font-medium mb-1">Precio (COP)</label>
            <input
              type="number"
              value={applyPrice}
              onChange={(e) => setApplyPrice(e.target.value)}
              onWheel={(e) => e.currentTarget.blur()}
              placeholder="Ej: 79900"
              className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-black text-sm [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Género</label>
            <ChipMultiSelect
              options={genders.map((gender) => ({ id: gender.id, label: gender.name }))}
              selectedIds={applyGenderIds}
              onChange={setApplyGenderIds}
              singleSelect
            />
          </div>
        </div>
        <button
          type="button"
          onClick={handleApplyToAll}
          disabled={!applyPrice && applyGenderIds.length === 0}
          className="mt-4 text-sm border dark:border-gray-700 rounded-lg px-4 py-2 hover:border-black dark:hover:border-gray-300 transition disabled:opacity-50"
        >
          Aplicar a las {caps.length} gorras
        </button>
      </div>

      <div className="flex flex-col gap-3">
        <h2 className="font-semibold">Configuración individual ({caps.length})</h2>
        {caps.map((cap) => (
          <BulkEditCapCard
            key={cap.id}
            cap={cap}
            draft={drafts[cap.id] ?? draftFromCap(cap)}
            onDraftChange={(next) => handleDraftChange(cap.id, next)}
            genders={genders}
          />
        ))}
      </div>

      <button
        type="submit"
        disabled={isPending}
        className="w-full bg-black text-white py-3 rounded-lg hover:bg-gray-800 transition disabled:opacity-50 text-sm font-medium"
      >
        {isPending ? 'Guardando cambios...' : `Guardar cambios (${caps.length})`}
      </button>
    </form>
  )
}
