'use client'

import { forwardRef, useEffect, useImperativeHandle, useState } from 'react'
import { Check, Info, Loader2, Plus, X } from 'lucide-react'
import { SIZE_ORDER } from '@/lib/constants/size_order'
import SizeSelector from '@/components/ui/SizeSelector'
import { useReferenceSlots, type ReferenceSlot } from '@/lib/hooks/useReferenceSlots'

export type ComboProductsPickerInitialItem = { id: string; reference: string; name: string }

export type ComboProductsPickerData = {
  tshirtItems: { id: string; quantity: number }[]
  capItems: { id: string; quantity: number }[]
  sizes: string[]
  isValid: boolean
  errorMessage: string | null
}

export type ComboProductsPickerHandle = {
  getData: () => ComboProductsPickerData
}

export type ComboProductsPickerResolvedItem = { name: string; reference: string }

type ComboProductsPickerProps = {
  initialTshirtItems: ComboProductsPickerInitialItem[]
  initialCapItems: ComboProductsPickerInitialItem[]
  initialSizes: string[]
  // El combo que se está editando (undefined al crear) — se excluye de
  // "esta referencia ya pertenece a otro combo" (ver useReferenceSlots.ts):
  // ese mensaje informativo no debe dispararse contra el propio combo.
  comboId?: string
  // Notifica en vivo qué camisetas/gorras quedaron con referencia válida
  // (nombre + referencia, en el orden de los slots) — usado por
  // ComboForm.tsx para autogenerar la Descripción (ver
  // lib/utils/combo_description.ts) sin tener que reconstruir acá la
  // lógica de resolución de useReferenceSlots.
  onItemsChange?: (tshirts: ComboProductsPickerResolvedItem[], caps: ComboProductsPickerResolvedItem[]) => void
}

const MAX_SLOTS = 5

// Fila de un input de referencia con feedback en vivo — mismo lenguaje
// visual que PasswordRequirementsList.tsx (Check/X verde/rojo, text-xs) en
// vez de un checklist, aplicado a un único input.
function ReferenceSlotRow({
  slot,
  onChange,
  onRemove,
  placeholder,
}: {
  slot: ReferenceSlot
  onChange: (value: string) => void
  onRemove: () => void
  placeholder: string
}) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <input
          type="text"
          value={slot.input}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="flex-1 border rounded-lg px-4 py-2.5 outline-none focus:ring-2 focus:ring-black text-sm bg-white dark:bg-gray-900 dark:border-gray-700 dark:text-gray-100 dark:focus:ring-gray-400 uppercase placeholder:normal-case"
        />
        {slot.status === 'pending' && <Loader2 size={16} className="animate-spin text-gray-400 dark:text-gray-500 shrink-0" />}
        {slot.status === 'valid' && <Check size={16} className="text-green-600 dark:text-green-400 shrink-0" />}
        {(slot.status === 'invalid' || slot.status === 'duplicate') && <X size={16} className="text-red-600 dark:text-red-400 shrink-0" />}
        <button
          type="button"
          onClick={onRemove}
          className="text-gray-400 dark:text-gray-500 hover:text-red-600 dark:hover:text-red-400 transition shrink-0"
          aria-label="Quitar"
        >
          <X size={16} />
        </button>
      </div>
      {slot.status === 'valid' && (
        <p className="text-xs text-green-600 dark:text-green-400 flex items-center gap-1.5">
          <Check size={12} /> {slot.resolvedName}
        </p>
      )}
      {slot.status === 'valid' && slot.crossComboInfo && (
        <p className="text-xs text-gray-500 dark:text-gray-400 flex items-center gap-1.5">
          <Info size={12} className="shrink-0" /> {slot.crossComboInfo}
        </p>
      )}
      {slot.status === 'invalid' && (
        <p className="text-xs text-red-600 dark:text-red-400 flex items-center gap-1.5">
          <X size={12} /> No existe ningún producto con esa referencia
        </p>
      )}
      {slot.status === 'duplicate' && (
        <p className="text-xs text-red-600 dark:text-red-400 flex items-center gap-1.5">
          <X size={12} /> Esta referencia ya está aplicada a este combo.
        </p>
      )}
    </div>
  )
}

// Selector de "Productos incluidos" del Combo, por referencia exacta en vez
// de una lista completa de camisetas/gorras (ver punto 2 de la tarea: se
// elimina el comportamiento anterior de mostrar todo el catálogo). Cada
// input se resuelve de forma independiente y en vivo contra
// resolveProductReferenceAction (useReferenceSlots.ts) — case-insensitive,
// sin exponer qué otras referencias existen. Repetir una referencia en dos
// inputs no es error: se fusiona como cantidad > 1 al guardar (ver
// mergeAndValidateItems en admin_combos_actions.ts), preservando la
// cantidad explícita que ya soporta la arquitectura (combo_tshirt_items.
// quantity / combo_cap_items.quantity).
// SizeSelector se reutiliza igual que antes (modo selección múltiple, mismo
// patrón que BulkVariantsPicker) para las 1..N tallas del combo, que solo
// tienen sentido si hay al menos una camiseta incluida.
const ComboProductsPicker = forwardRef<ComboProductsPickerHandle, ComboProductsPickerProps>(function ComboProductsPicker(
  { initialTshirtItems, initialCapItems, initialSizes, comboId, onItemsChange },
  ref
) {
  const tshirtSlots = useReferenceSlots('tshirt', initialTshirtItems, MAX_SLOTS, comboId)
  const capSlots = useReferenceSlots('cap', initialCapItems, MAX_SLOTS, comboId)
  const [sizes, setSizes] = useState<string[]>(initialSizes)

  function toggleSize(s: string) {
    setSizes((prev) => (prev.includes(s) ? prev.filter((existing) => existing !== s) : [...prev, s]))
  }

  // Avisa a ComboForm (autogeneración de Descripción, ver
  // lib/utils/combo_description.ts) cada vez que cambia qué productos
  // quedaron con referencia válida — solo `status === 'valid'` (los
  // pendientes/inválidos/duplicados no forman parte del combo todavía).
  useEffect(() => {
    if (!onItemsChange) return

    const validTshirts = tshirtSlots.slots
      .filter((slot) => slot.status === 'valid' && slot.resolvedName && slot.resolvedReference)
      .map((slot) => ({ name: slot.resolvedName as string, reference: slot.resolvedReference as string }))

    const validCaps = capSlots.slots
      .filter((slot) => slot.status === 'valid' && slot.resolvedName && slot.resolvedReference)
      .map((slot) => ({ name: slot.resolvedName as string, reference: slot.resolvedReference as string }))

    onItemsChange(validTshirts, validCaps)
  }, [tshirtSlots.slots, capSlots.slots, onItemsChange])

  useImperativeHandle(ref, () => ({
    getData(): ComboProductsPickerData {
      if (tshirtSlots.hasBlockingIssues || capSlots.hasBlockingIssues) {
        return {
          tshirtItems: [],
          capItems: [],
          sizes,
          isValid: false,
          errorMessage: 'Hay referencias de productos inválidas, duplicadas o pendientes de validar',
        }
      }

      if (tshirtSlots.resolvedItems.length === 0 && capSlots.resolvedItems.length === 0) {
        return {
          tshirtItems: [],
          capItems: [],
          sizes,
          isValid: false,
          errorMessage: 'Agrega al menos una camiseta o gorra al combo',
        }
      }

      if (tshirtSlots.resolvedItems.length > 0 && sizes.length === 0) {
        return {
          tshirtItems: tshirtSlots.resolvedItems,
          capItems: capSlots.resolvedItems,
          sizes,
          isValid: false,
          errorMessage: 'Selecciona al menos una talla para las camisetas del combo',
        }
      }

      return {
        tshirtItems: tshirtSlots.resolvedItems,
        capItems: capSlots.resolvedItems,
        sizes,
        isValid: true,
        errorMessage: null,
      }
    },
  }))

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h3 className="font-semibold mb-1">Camisetas incluidas</h3>
        <p className="text-xs text-gray-400 dark:text-gray-500 mb-3">
          Escribe la referencia exacta de cada camiseta (ej: MDC-0001). Máximo {MAX_SLOTS}.
        </p>
        <div className="flex flex-col gap-2">
          {tshirtSlots.slots.map((slot) => (
            <ReferenceSlotRow
              key={slot.key}
              slot={slot}
              placeholder="MDC-0001"
              onChange={(value) => tshirtSlots.updateSlot(slot.key, value)}
              onRemove={() => tshirtSlots.removeSlot(slot.key)}
            />
          ))}
        </div>
        <button
          type="button"
          onClick={tshirtSlots.addSlot}
          disabled={!tshirtSlots.canAddMore}
          className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-black dark:text-gray-100 hover:text-gray-600 dark:hover:text-gray-400 transition disabled:opacity-40 disabled:hover:text-black dark:disabled:hover:text-gray-100"
        >
          <Plus size={14} /> Agregar camiseta
        </button>
      </div>

      {tshirtSlots.resolvedItems.length > 0 && (
        <div>
          <label className="block text-sm font-medium mb-2">
            Tallas del combo <span className="text-red-600 dark:text-red-400">*</span>
          </label>
          <p className="text-xs text-gray-400 dark:text-gray-500 mb-3">
            Selecciona una, varias o todas — aplican a todas las camisetas incluidas en este combo.
          </p>
          <SizeSelector sizes={SIZE_ORDER} isSelected={(s) => sizes.includes(s)} onSelect={toggleSize} />
        </div>
      )}

      <div>
        <h3 className="font-semibold mb-1">Gorras incluidas</h3>
        <p className="text-xs text-gray-400 dark:text-gray-500 mb-3">
          Escribe la referencia exacta de cada gorra (ej: MDCG-0001). Máximo {MAX_SLOTS}.
        </p>
        <div className="flex flex-col gap-2">
          {capSlots.slots.map((slot) => (
            <ReferenceSlotRow
              key={slot.key}
              slot={slot}
              placeholder="MDCG-0001"
              onChange={(value) => capSlots.updateSlot(slot.key, value)}
              onRemove={() => capSlots.removeSlot(slot.key)}
            />
          ))}
        </div>
        <button
          type="button"
          onClick={capSlots.addSlot}
          disabled={!capSlots.canAddMore}
          className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-black dark:text-gray-100 hover:text-gray-600 dark:hover:text-gray-400 transition disabled:opacity-40 disabled:hover:text-black dark:disabled:hover:text-gray-100"
        >
          <Plus size={14} /> Agregar gorra
        </button>
      </div>
    </div>
  )
})

export default ComboProductsPicker
