'use client'

import { useState } from 'react'
import Image from 'next/image'
import { ChevronDown, ChevronUp } from 'lucide-react'
import type { Category, Gender, Promotion, Tag, Tshirt } from '@/types/database'
import TshirtImagesManager from './TshirtImagesManager'
import TshirtFieldOverridesPanel, { type DraftTshirtOverrides } from './TshirtFieldOverridesPanel'
import TshirtReferenceBadge from '@/components/ui/TshirtReferenceBadge'

export type BulkEditDraft = { name: string; description: string }

type BulkEditCardProps = {
  tshirt: Tshirt
  draft: BulkEditDraft
  onDraftChange: (next: BulkEditDraft) => void
  categories: Category[]
  genders: Gender[]
  tags: Tag[]
  tagCategoryIds: Record<string, string[]>
  availablePromotions: Promotion[]
  overrides: DraftTshirtOverrides
  onOverridesChange: (next: DraftTshirtOverrides) => void
  currentPromotionId: string | null
  // Inventario ACTUAL de las variantes de esta camiseta, por variant_id —
  // una ausente sigue "no gestionada" (ver getVariantStockMap en
  // stock_service.ts, resuelto por BulkEditForm/la página que la monta).
  variantStock: Record<string, number>
}

// Fila expandible de una camiseta dentro de "Configuración individual"
// (Edición Masiva) — colapsada muestra lo esencial (miniatura, nombre,
// precio) para que la pantalla siga siendo manejable con muchas camisetas
// seleccionadas; expandida permite editar nombre/descripción, reutiliza
// TshirtImagesManager TAL CUAL — el mismo componente del CRUD individual
// (ver /admin/camisetas/[id]) — para imagen principal e imágenes
// secundarias, y debajo de Descripción los mismos botones "Asignar ...
// individual" y modales que Carga Masiva (TshirtFieldOverridesPanel,
// compartido, no una segunda implementación). Como la camiseta ya existe en
// la base de datos (a diferencia de Carga Masiva, donde todavía no existía
// la fila), no hace falta ninguna versión "borrador" de imágenes: los
// cambios persisten de inmediato, igual que en la edición individual, sin
// esperar al botón "Guardar cambios" de esta pantalla (que solo agrupa
// nombre/descripción/configuración global/overrides individuales). Cada
// modal de override abre mostrando el valor ACTUALMENTE guardado de esta
// camiseta (precio, categorías, géneros, etiquetas, variantes, promoción
// manual) como fallback cuando todavía no tiene un override propio — ver
// los `fallback*` que arma BulkEditForm a partir de `tshirt`.
export default function BulkEditCard({
  tshirt,
  draft,
  onDraftChange,
  categories,
  genders,
  tags,
  tagCategoryIds,
  availablePromotions,
  overrides,
  onOverridesChange,
  currentPromotionId,
  variantStock,
}: BulkEditCardProps) {
  const [expanded, setExpanded] = useState(false)
  const mainImage = tshirt.image[0] ?? null

  return (
    <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 overflow-hidden">
      <div
        role="button"
        tabIndex={0}
        onClick={() => setExpanded((prev) => !prev)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            setExpanded((prev) => !prev)
          }
        }}
        className="w-full flex items-center gap-4 px-4 py-3 text-left hover:bg-gray-50 dark:hover:bg-gray-800 transition cursor-pointer"
      >
        {mainImage ? (
          <Image src={mainImage.url} alt="" width={40} height={40} className="w-10 h-10 object-cover rounded-lg shrink-0" />
        ) : (
          <div className="w-10 h-10 bg-gray-100 dark:bg-gray-800 rounded-lg shrink-0" />
        )}
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium truncate">{draft.name || tshirt.name}</p>
          <div className="flex items-center gap-2 text-xs text-gray-400 dark:text-gray-500">
            <span className="font-bold">${tshirt.price.toLocaleString('es-CO')}</span>
            <span>·</span>
            <TshirtReferenceBadge reference={tshirt.reference} />
          </div>
        </div>
        {expanded ? <ChevronUp size={16} className="text-gray-400 dark:text-gray-500 shrink-0" /> : <ChevronDown size={16} className="text-gray-400 dark:text-gray-500 shrink-0" />}
      </div>

      {expanded && (
        <div className="border-t dark:border-gray-800 px-4 py-4 flex flex-col gap-4">
          <TshirtImagesManager tshirtId={tshirt.id} images={tshirt.image} />

          <div>
            <label className="block text-xs font-medium mb-1">
              Nombre <span className="text-red-600 dark:text-red-400">*</span>
            </label>
            <input
              type="text"
              value={draft.name}
              onChange={(e) => onDraftChange({ ...draft, name: e.target.value })}
              className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-black text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Descripción</label>
            <textarea
              value={draft.description}
              onChange={(e) => onDraftChange({ ...draft, description: e.target.value })}
              rows={2}
              className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-black text-sm resize-none"
            />
          </div>

          <TshirtFieldOverridesPanel
            overrides={overrides}
            onOverridesChange={onOverridesChange}
            categories={categories}
            genders={genders}
            tags={tags}
            tagCategoryIds={tagCategoryIds}
            availablePromotions={availablePromotions}
            fallbackPrice={String(tshirt.price)}
            fallbackVariants={tshirt.tshirt_variants.map((variant) => ({
              color: variant.color,
              size: variant.size,
              stock: variantStock[variant.id] !== undefined ? String(variantStock[variant.id]) : '',
            }))}
            fallbackPromotionId={currentPromotionId}
            fallbackCategoryIds={tshirt.categories.map((category) => category.id)}
            fallbackGenderIds={tshirt.genders.map((gender) => gender.id)}
            fallbackTagIds={tshirt.tags.map((tag) => tag.id)}
          />
        </div>
      )}
    </div>
  )
}
