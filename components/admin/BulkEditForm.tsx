'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { Category, Gender, Promotion, Tag, Tshirt } from '@/types/database'
import { useToast } from '@/contexts/ToastContext'
import { defaultKnownVariants } from '@/lib/utils/tshirt_variant_groups'
import { parseVariantStockInput } from '@/lib/stock/variant_stock_input'
import { bulkUpdateTshirtsAction } from '@/lib/actions/admin_tshirts_bulk_edit_actions'
import type { BulkEditItemInput } from '@/lib/actions/admin_tshirts_bulk_edit_types'
import { clearBulkEditDraft, loadBulkEditDraft, saveBulkEditDraft } from '@/lib/admin/bulk_edit_draft_storage'
import BulkEditGlobalConfigForm, { type BulkEditGlobalConfig } from './BulkEditGlobalConfigForm'
import BulkEditCard, { type BulkEditDraft } from './BulkEditCard'
import { type DraftTshirtOverrides } from './TshirtFieldOverridesPanel'
import FormAlert from './FormAlert'

type BulkEditFormProps = {
  tshirts: Tshirt[]
  categories: Category[]
  genders: Gender[]
  tags: Tag[]
  tagCategoryIds: Record<string, string[]>
  availablePromotions: Promotion[]
  // Promoción manual (source === 'product') actualmente aplicada a cada
  // camiseta — ver page.tsx (getPromotionsForTshirt). Se pasa hacia abajo
  // hasta BulkEditCard para que el modal de promoción abra mostrando el
  // valor real ya guardado, no la configuración global.
  manualPromotionIdByTshirtId: Record<string, string | null>
  // Inventario ACTUAL de las variantes de cada camiseta seleccionada, por
  // tshirtId -> variant_id -> on_hand (ver getVariantStockMap en
  // stock_service.ts, resuelto por page.tsx) — se usa para prellenar
  // fallbackVariants en cada BulkEditCard, nunca para inventar valores.
  variantStockByTshirtId: Record<string, Record<string, number>>
  returnTo: string
}

function emptyGlobalConfig(): BulkEditGlobalConfig {
  return {
    price: { enabled: false, value: '' },
    category: { enabled: false, categoryIds: [], genderIds: [], tagIds: [] },
    variants: { enabled: false, value: defaultKnownVariants() },
    promotion: { enabled: false, value: null },
    madeToOrder: { enabled: false, value: true },
  }
}

// Orquestador de "Edición Masiva": pantalla nueva y distinta de Carga
// Masiva, solo para editar/eliminar camisetas YA EXISTENTES seleccionadas
// desde el Dashboard (ver BulkTshirtActionsBar en TshirtList.tsx). Combina:
// "Configuración global" (BulkEditGlobalConfigForm, opt-in por campo) y
// "Configuración individual" (una BulkEditCard expandible por camiseta, con
// nombre/descripción/imágenes propias, más los mismos botones "Asignar ...
// individual" y modales que Carga Masiva — TshirtFieldOverridesPanel,
// compartido, ver DraftTshirtOverrides). Para cada camiseta, el override
// individual (si lo tiene) gana sobre el campo global activado, que a su
// vez gana sobre "no tocar" — se resuelve acá mismo antes de armar un único
// payload y enviarlo en una sola llamada a bulkUpdateTshirtsAction. El CRUD
// individual (TshirtForm) y Carga Masiva (BulkTshirtForm) siguen existiendo
// sin cambios.
export default function BulkEditForm({
  tshirts,
  categories,
  genders,
  tags,
  tagCategoryIds,
  availablePromotions,
  manualPromotionIdByTshirtId,
  variantStockByTshirtId,
  returnTo,
}: BulkEditFormProps) {
  const router = useRouter()
  const { showToast } = useToast()

  const [drafts, setDrafts] = useState<Record<string, BulkEditDraft>>(() =>
    Object.fromEntries(tshirts.map((tshirt) => [tshirt.id, { name: tshirt.name, description: tshirt.description ?? '' }]))
  )
  const [overridesByTshirtId, setOverridesByTshirtId] = useState<Record<string, DraftTshirtOverrides>>({})
  const [globalConfig, setGlobalConfig] = useState<BulkEditGlobalConfig>(emptyGlobalConfig)
  const [state, setState] = useState<{ error?: string; success?: string }>({})
  const [isPending, startTransition] = useTransition()

  // Identifica este lote de Edición Masiva (el ?ids= de la URL) para no
  // restaurar por error un borrador guardado para una selección distinta de
  // camisetas.
  const idsKey = useMemo(() => tshirts.map((tshirt) => tshirt.id).slice().sort().join(','), [tshirts])

  // Restaura el progreso guardado (si lo hay y corresponde a este mismo
  // lote) al montar — el admin puede haber recargado a mitad de la edición.
  useEffect(() => {
    const draft = loadBulkEditDraft()
    if (!draft || draft.idsKey !== idsKey) return
    /* eslint-disable react-hooks/set-state-in-effect -- hidratación única de
       un borrador externo (localStorage) al montar, no una sincronización
       derivada de props/estado. */
    setDrafts(draft.drafts)
    setOverridesByTshirtId(draft.overridesByTshirtId)
    // Merge sobre la forma vigente: un borrador guardado antes de agregar un
    // campo nuevo (ej. `madeToOrder`) no lo trae, y leerlo sin default
    // rompería el formulario.
    setGlobalConfig({ ...emptyGlobalConfig(), ...draft.globalConfig })
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [idsKey])

  // Persiste el progreso en cada cambio, con un pequeño debounce (via
  // cleanup de useEffect) para no escribir en localStorage en cada tecla.
  useEffect(() => {
    const timer = setTimeout(
      () => saveBulkEditDraft({ idsKey, drafts, overridesByTshirtId, globalConfig }),
      400
    )
    return () => clearTimeout(timer)
  }, [idsKey, drafts, overridesByTshirtId, globalConfig])

  function handleDraftChange(tshirtId: string, next: BulkEditDraft) {
    setDrafts((prev) => ({ ...prev, [tshirtId]: next }))
  }

  function handleOverridesChange(tshirtId: string, next: DraftTshirtOverrides) {
    setOverridesByTshirtId((prev) => ({ ...prev, [tshirtId]: next }))
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setState({})

    for (const tshirt of tshirts) {
      const draft = drafts[tshirt.id]
      if (!draft?.name.trim()) return setState({ error: `${tshirt.name}: el nombre es requerido` })

      const overrides = overridesByTshirtId[tshirt.id]
      if (overrides?.price !== undefined) {
        const overridePrice = Number(overrides.price)
        if (!overrides.price || Number.isNaN(overridePrice) || overridePrice <= 0) {
          return setState({ error: `${tshirt.name}: el precio individual debe ser un número mayor a 0` })
        }
      }
      if (overrides?.variants !== undefined) {
        if (overrides.variants.length === 0) {
          return setState({ error: `${tshirt.name}: selecciona al menos una variante individual` })
        }
        // Editar variantes acá reemplaza TODAS las de la camiseta (ver
        // bulkUpdateTshirtsAction) — el inventario es obligatorio para cada
        // una, sin excepción.
        for (const variant of overrides.variants) {
          if (parseVariantStockInput(variant.stock) === null) {
            return setState({ error: `${tshirt.name}: inventario inválido en ${variant.color} ${variant.size}` })
          }
        }
      }
      if (overrides?.categoryIds !== undefined && overrides.categoryIds.length === 0) {
        return setState({ error: `${tshirt.name}: selecciona una colección individual` })
      }
      if (overrides?.genderIds !== undefined && overrides.genderIds.length === 0) {
        return setState({ error: `${tshirt.name}: selecciona un género individual` })
      }
    }

    if (globalConfig.price.enabled) {
      const priceNumber = Number(globalConfig.price.value)
      if (!globalConfig.price.value || Number.isNaN(priceNumber) || priceNumber <= 0) {
        return setState({ error: 'El precio debe ser un número mayor a 0' })
      }
    }
    if (globalConfig.category.enabled) {
      if (globalConfig.category.categoryIds.length === 0) return setState({ error: 'Selecciona una colección' })
      if (globalConfig.category.genderIds.length === 0) return setState({ error: 'Selecciona un género' })
    }
    if (globalConfig.variants.enabled) {
      if (globalConfig.variants.value.length === 0) {
        return setState({ error: 'Selecciona al menos una variante (color y talla)' })
      }
      for (const variant of globalConfig.variants.value) {
        if (parseVariantStockInput(variant.stock) === null) {
          return setState({ error: `Inventario inválido en ${variant.color} ${variant.size}` })
        }
      }
    }

    startTransition(async () => {
      const result = await bulkUpdateTshirtsAction({
        items: tshirts.map((tshirt) => {
          const draft = drafts[tshirt.id]
          const overrides = overridesByTshirtId[tshirt.id] ?? {}
          const item: BulkEditItemInput = { tshirtId: tshirt.id }

          const trimmedName = draft.name.trim()
          const trimmedDescription = draft.description.trim()
          if (trimmedName !== tshirt.name) item.name = trimmedName
          if (trimmedDescription !== (tshirt.description ?? '')) item.description = trimmedDescription

          // Prioridad por camiseta: override individual > campo global
          // activado > no tocar (ver comentario del componente).
          if (overrides.price !== undefined) {
            item.price = Number(overrides.price)
          } else if (globalConfig.price.enabled) {
            item.price = Number(globalConfig.price.value)
          }

          if (overrides.categoryIds !== undefined) {
            item.categoryIds = overrides.categoryIds
            item.genderIds = overrides.genderIds
            item.tagIds = overrides.tagIds
          } else if (globalConfig.category.enabled) {
            item.categoryIds = globalConfig.category.categoryIds
            item.genderIds = globalConfig.category.genderIds
            item.tagIds = globalConfig.category.tagIds
          }

          if (overrides.variants !== undefined) {
            item.variants = overrides.variants
          } else if (globalConfig.variants.enabled) {
            item.variants = globalConfig.variants.value
          }

          if (overrides.promotionId !== undefined) {
            item.promotionId = overrides.promotionId
          } else if (globalConfig.promotion.enabled) {
            item.promotionId = globalConfig.promotion.value
          }

          if (globalConfig.madeToOrder.enabled) {
            item.madeToOrder = globalConfig.madeToOrder.value
          }

          return item
        }),
      })

      if (result.error) return setState({ error: result.error })

      clearBulkEditDraft()
      showToast(result.success ?? 'Camisetas actualizadas')
      router.push(returnTo || '/admin/camisetas')
    })
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-8 pb-4">
      <FormAlert error={state.error} success={state.success} />

      <BulkEditGlobalConfigForm
        categories={categories}
        genders={genders}
        tags={tags}
        tagCategoryIds={tagCategoryIds}
        availablePromotions={availablePromotions}
        value={globalConfig}
        onChange={setGlobalConfig}
      />

      <div className="flex flex-col gap-3">
        <h2 className="font-semibold">Configuración individual ({tshirts.length})</h2>
        {tshirts.map((tshirt) => (
          <BulkEditCard
            key={tshirt.id}
            tshirt={tshirt}
            draft={drafts[tshirt.id] ?? { name: tshirt.name, description: tshirt.description ?? '' }}
            onDraftChange={(next) => handleDraftChange(tshirt.id, next)}
            categories={categories}
            genders={genders}
            tags={tags}
            tagCategoryIds={tagCategoryIds}
            availablePromotions={availablePromotions}
            overrides={overridesByTshirtId[tshirt.id] ?? {}}
            onOverridesChange={(next) => handleOverridesChange(tshirt.id, next)}
            currentPromotionId={manualPromotionIdByTshirtId[tshirt.id] ?? null}
            variantStock={variantStockByTshirtId[tshirt.id] ?? {}}
          />
        ))}
      </div>

      <button
        type="submit"
        disabled={isPending}
        className="w-full bg-black text-white py-3 rounded-lg hover:bg-gray-800 transition disabled:opacity-50 text-sm font-medium"
      >
        {isPending ? 'Guardando cambios...' : `Guardar cambios (${tshirts.length})`}
      </button>
    </form>
  )
}
