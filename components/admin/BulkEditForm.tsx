'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { Category, Gender, Promotion, Tag, Tshirt } from '@/types/database'
import { useToast } from '@/contexts/ToastContext'
import { defaultKnownVariants } from '@/lib/utils/tshirt_variant_groups'
import { bulkUpdateTshirtsAction } from '@/lib/actions/admin_tshirts_bulk_edit_actions'
import BulkEditGlobalConfigForm, { type BulkEditGlobalConfig } from './BulkEditGlobalConfigForm'
import BulkEditCard, { type BulkEditDraft } from './BulkEditCard'
import FormAlert from './FormAlert'

type BulkEditFormProps = {
  tshirts: Tshirt[]
  categories: Category[]
  genders: Gender[]
  tags: Tag[]
  tagCategoryIds: Record<string, string[]>
  availablePromotions: Promotion[]
  returnTo: string
}

function emptyGlobalConfig(): BulkEditGlobalConfig {
  return {
    price: { enabled: false, value: '' },
    category: { enabled: false, categoryIds: [], genderIds: [], tagIds: [] },
    variants: { enabled: false, value: defaultKnownVariants() },
    promotion: { enabled: false, value: null },
  }
}

// Orquestador de "Edición Masiva": pantalla nueva y distinta de Carga
// Masiva, solo para editar/eliminar camisetas YA EXISTENTES seleccionadas
// desde el Dashboard (ver BulkTshirtActionsBar en TshirtList.tsx). Combina:
// "Configuración global" (BulkEditGlobalConfigForm, opt-in por campo) y
// "Configuración individual" (una BulkEditCard expandible por camiseta,
// con nombre/descripción/imágenes propias — imágenes vía TshirtImagesManager
// tal cual, persistencia inmediata igual que el CRUD individual). Al
// guardar, arma un único payload (nombre/descripción por camiseta +
// configuración global activada) y lo envía en una sola llamada a
// bulkUpdateTshirtsAction — el CRUD individual (TshirtForm) y Carga Masiva
// (BulkTshirtForm) siguen existiendo sin cambios.
export default function BulkEditForm({
  tshirts,
  categories,
  genders,
  tags,
  tagCategoryIds,
  availablePromotions,
  returnTo,
}: BulkEditFormProps) {
  const router = useRouter()
  const { showToast } = useToast()

  const [drafts, setDrafts] = useState<Record<string, BulkEditDraft>>(() =>
    Object.fromEntries(tshirts.map((tshirt) => [tshirt.id, { name: tshirt.name, description: tshirt.description ?? '' }]))
  )
  const [globalConfig, setGlobalConfig] = useState<BulkEditGlobalConfig>(emptyGlobalConfig)
  const [state, setState] = useState<{ error?: string; success?: string }>({})
  const [isPending, startTransition] = useTransition()

  function handleDraftChange(tshirtId: string, next: BulkEditDraft) {
    setDrafts((prev) => ({ ...prev, [tshirtId]: next }))
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setState({})

    for (const tshirt of tshirts) {
      const draft = drafts[tshirt.id]
      if (!draft?.name.trim()) return setState({ error: `${tshirt.name}: el nombre es requerido` })
    }

    if (globalConfig.price.enabled) {
      const priceNumber = Number(globalConfig.price.value)
      if (!globalConfig.price.value || Number.isNaN(priceNumber) || priceNumber <= 0) {
        return setState({ error: 'El precio debe ser un número mayor a 0' })
      }
    }
    if (globalConfig.category.enabled) {
      if (globalConfig.category.categoryIds.length === 0) return setState({ error: 'Selecciona una categoría' })
      if (globalConfig.category.genderIds.length === 0) return setState({ error: 'Selecciona al menos un género' })
    }
    if (globalConfig.variants.enabled && globalConfig.variants.value.length === 0) {
      return setState({ error: 'Selecciona al menos una variante (color y talla)' })
    }

    startTransition(async () => {
      const result = await bulkUpdateTshirtsAction({
        items: tshirts.map((tshirt) => {
          const draft = drafts[tshirt.id]
          const item: { tshirtId: string; name?: string; description?: string } = { tshirtId: tshirt.id }
          const trimmedName = draft.name.trim()
          const trimmedDescription = draft.description.trim()
          if (trimmedName !== tshirt.name) item.name = trimmedName
          if (trimmedDescription !== (tshirt.description ?? '')) item.description = trimmedDescription
          return item
        }),
        global: {
          price: { enabled: globalConfig.price.enabled, value: Number(globalConfig.price.value) || 0 },
          category: globalConfig.category,
          variants: globalConfig.variants,
          promotion: globalConfig.promotion,
        },
      })

      if (result.error) return setState({ error: result.error })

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
