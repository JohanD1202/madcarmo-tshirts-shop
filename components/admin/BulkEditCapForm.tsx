'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { Cap, Category, Gender, Tag } from '@/types/database'
import { useToast } from '@/contexts/ToastContext'
import { bulkUpdateCapsAction } from '@/lib/actions/admin_caps_bulk_edit_actions'
import type { BulkEditCapItemInput } from '@/lib/actions/admin_caps_bulk_edit_types'
import { clearBulkCapEditDraft, loadBulkCapEditDraft, saveBulkCapEditDraft } from '@/lib/admin/bulk_cap_edit_draft_storage'
import { parseVariantStockInput } from '@/lib/stock/variant_stock_input'
import BulkCapEditGlobalConfigForm, { type BulkCapEditGlobalConfig } from './BulkCapEditGlobalConfigForm'
import BulkEditCapCard, { type BulkEditCapDraft } from './BulkEditCapCard'
import { type DraftCapOverrides } from './CapFieldOverridesPanel'
import FormAlert from './FormAlert'

type BulkEditCapFormProps = {
  caps: Cap[]
  categories: Category[]
  genders: Gender[]
  tags: Tag[]
  tagCategoryIds: Record<string, string[]>
  // Inventario ACTUAL de cada gorra seleccionada, por capId — '' si esa
  // gorra todavía no está gestionada (ver getVariantStockMap en
  // stock_service.ts, resuelto por app/admin/gorras/edicion-masiva/page.tsx).
  capStock: Record<string, string>
  returnTo: string
}

function draftFromCap(cap: Cap): BulkEditCapDraft {
  return { name: cap.name, description: cap.description ?? '' }
}

function emptyGlobalConfig(): BulkCapEditGlobalConfig {
  return {
    price: { enabled: false, value: '' },
    stock: { enabled: false, value: '' },
    details: { enabled: false, genderIds: [], color: '', colorHex: '', categoryIds: [], tagIds: [] },
    madeToOrder: { enabled: false, value: true },
  }
}

// Orquestador de "Edición Masiva de Gorras": pantalla nueva y distinta de
// Carga Masiva, solo para editar/eliminar gorras YA EXISTENTES seleccionadas
// desde el Dashboard (ver BulkCapActionsBar en CapList.tsx). Combina:
// "Configuración global" (BulkCapEditGlobalConfigForm, opt-in por campo) y
// "Configuración individual" (una BulkEditCapCard expandible por gorra, con
// nombre/descripción/imágenes propias, más los mismos botones "Asignar ...
// individual" y modales que Carga Masiva — CapFieldOverridesPanel,
// compartido, ver DraftCapOverrides). Mismo patrón que BulkEditForm
// (camisetas): para cada gorra, el override individual (si lo tiene) gana
// sobre el campo global activado, que a su vez gana sobre "no tocar" — se
// resuelve acá mismo antes de armar un único payload y enviarlo en una sola
// llamada a bulkUpdateCapsAction. Ya NO hay botón "Aplicar a todas". El CRUD
// individual (CapForm) y Carga Masiva (BulkCapForm) siguen existiendo sin
// cambios.
export default function BulkEditCapForm({ caps, categories, genders, tags, tagCategoryIds, capStock, returnTo }: BulkEditCapFormProps) {
  const router = useRouter()
  const { showToast } = useToast()

  const [drafts, setDrafts] = useState<Record<string, BulkEditCapDraft>>(() =>
    Object.fromEntries(caps.map((cap) => [cap.id, draftFromCap(cap)]))
  )
  const [overridesByCapId, setOverridesByCapId] = useState<Record<string, DraftCapOverrides>>({})
  const [globalConfig, setGlobalConfig] = useState<BulkCapEditGlobalConfig>(emptyGlobalConfig)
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
    setOverridesByCapId(draft.overridesByCapId)
    // Merge sobre la forma vigente: un borrador guardado antes de agregar un
    // campo nuevo (ej. `madeToOrder`) no lo trae.
    setGlobalConfig({ ...emptyGlobalConfig(), ...draft.globalConfig })
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [idsKey])

  useEffect(() => {
    const timer = setTimeout(
      () => saveBulkCapEditDraft({ idsKey, drafts, overridesByCapId, globalConfig }),
      400
    )
    return () => clearTimeout(timer)
  }, [idsKey, drafts, overridesByCapId, globalConfig])

  function handleDraftChange(capId: string, next: BulkEditCapDraft) {
    setDrafts((prev) => ({ ...prev, [capId]: next }))
  }

  function handleOverridesChange(capId: string, next: DraftCapOverrides) {
    setOverridesByCapId((prev) => ({ ...prev, [capId]: next }))
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setState({})

    for (const cap of caps) {
      const draft = drafts[cap.id]
      if (!draft?.name.trim()) return setState({ error: `${cap.name}: el nombre es requerido` })

      const overrides = overridesByCapId[cap.id]
      if (overrides?.price !== undefined) {
        const overridePrice = Number(overrides.price)
        if (!overrides.price || Number.isNaN(overridePrice) || overridePrice <= 0) {
          return setState({ error: `${cap.name}: el precio individual debe ser un número mayor a 0` })
        }
      }
      if (overrides?.categoryIds !== undefined) {
        if ((overrides.genderIds?.length ?? 0) === 0) {
          return setState({ error: `${cap.name}: selecciona un género individual` })
        }
        if (!overrides.colorHex || !overrides.color?.trim()) {
          return setState({ error: `${cap.name}: selecciona un color individual` })
        }
        if (overrides.categoryIds.length === 0) {
          return setState({ error: `${cap.name}: selecciona una colección individual` })
        }
      }
      if (overrides?.stock !== undefined && parseVariantStockInput(overrides.stock) === null) {
        return setState({ error: `${cap.name}: inventario individual inválido` })
      }
    }

    if (globalConfig.price.enabled) {
      const priceNumber = Number(globalConfig.price.value)
      if (!globalConfig.price.value || Number.isNaN(priceNumber) || priceNumber <= 0) {
        return setState({ error: 'El precio debe ser un número mayor a 0' })
      }
    }
    if (globalConfig.details.enabled) {
      if (globalConfig.details.genderIds.length === 0) return setState({ error: 'Selecciona un género' })
      if (!globalConfig.details.colorHex || !globalConfig.details.color.trim()) {
        return setState({ error: 'Selecciona un color' })
      }
      if (globalConfig.details.categoryIds.length === 0) return setState({ error: 'Selecciona una colección' })
    }
    if (globalConfig.stock.enabled && parseVariantStockInput(globalConfig.stock.value) === null) {
      return setState({ error: 'Ingresa un inventario válido' })
    }

    startTransition(async () => {
      const result = await bulkUpdateCapsAction({
        items: caps.map((cap) => {
          const draft = drafts[cap.id]
          const overrides = overridesByCapId[cap.id] ?? {}
          const item: BulkEditCapItemInput = { capId: cap.id }

          const trimmedName = draft.name.trim()
          const trimmedDescription = draft.description.trim()
          if (trimmedName !== cap.name) item.name = trimmedName
          if (trimmedDescription !== (cap.description ?? '')) item.description = trimmedDescription

          // Prioridad por gorra: override individual > campo global activado
          // > no tocar (ver comentario del componente). Una clave AUSENTE en
          // `item` es lo único que distingue "no tocar" de un valor real —
          // por eso nunca se le asigna `undefined` a mano, solo se omite.
          if (overrides.price !== undefined) {
            item.price = Number(overrides.price)
          } else if (globalConfig.price.enabled) {
            item.price = Number(globalConfig.price.value)
          }

          if (overrides.stock !== undefined) {
            item.stock = overrides.stock
          } else if (globalConfig.stock.enabled) {
            item.stock = globalConfig.stock.value
          }

          if (overrides.categoryIds !== undefined) {
            item.categoryIds = overrides.categoryIds
            item.genderId = overrides.genderIds?.[0] ?? ''
            item.color = overrides.color
            item.colorHex = overrides.colorHex
            item.tagIds = overrides.tagIds ?? []
          } else if (globalConfig.details.enabled) {
            item.categoryIds = globalConfig.details.categoryIds
            item.genderId = globalConfig.details.genderIds[0] ?? ''
            item.color = globalConfig.details.color
            item.colorHex = globalConfig.details.colorHex
            item.tagIds = globalConfig.details.tagIds
          }

          if (globalConfig.madeToOrder.enabled) {
            item.madeToOrder = globalConfig.madeToOrder.value
          }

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
      <BulkCapEditGlobalConfigForm
        categories={categories}
        genders={genders}
        tags={tags}
        tagCategoryIds={tagCategoryIds}
        value={globalConfig}
        onChange={setGlobalConfig}
      />

      <div className="flex flex-col gap-3">
        <h2 className="font-semibold">Configuración individual ({caps.length})</h2>
        {caps.map((cap) => (
          <BulkEditCapCard
            key={cap.id}
            cap={cap}
            draft={drafts[cap.id] ?? draftFromCap(cap)}
            onDraftChange={(next) => handleDraftChange(cap.id, next)}
            categories={categories}
            genders={genders}
            tags={tags}
            tagCategoryIds={tagCategoryIds}
            overrides={overridesByCapId[cap.id] ?? {}}
            onOverridesChange={(next) => handleOverridesChange(cap.id, next)}
            fallbackStock={capStock[cap.id] ?? ''}
          />
        ))}
      </div>

      <FormAlert error={state.error} success={state.success} />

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
