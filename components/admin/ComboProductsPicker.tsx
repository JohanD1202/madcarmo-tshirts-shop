'use client'

import { forwardRef, useEffect, useImperativeHandle, useState } from 'react'
import { Check, Info, Loader2, Plus, X } from 'lucide-react'
import { SIZE_ORDER } from '@/lib/constants/size_order'
import SizeSelector from '@/components/ui/SizeSelector'
import ColorSelector from '@/components/ui/ColorSelector'
import { useReferenceSlots, type ReferenceSlot } from '@/lib/hooks/useReferenceSlots'

// `color` solo tiene sentido para camisetas (ver ComboTshirtItem.color) —
// se deja opcional acá en vez de crear un tipo aparte para
// initialCapItems porque ambos comparten el mismo array de props
// (initialTshirtItems / initialCapItems) con la misma forma.
export type ComboProductsPickerInitialItem = { id: string; reference: string; name: string; color?: string | null }

export type ComboProductsPickerData = {
  // Un Combo fija un único color real por camiseta (ver punto "MUY
  // IMPORTANTE: tallas" de la auditoría de Inventario Dinámico de Combos):
  // color siempre viene poblado cuando isValid=true — null solo puede
  // aparecer en un resultado inválido (getData ya bloqueó el guardado antes
  // de llegar acá, ver más abajo).
  tshirtItems: { id: string; quantity: number; color: string | null }[]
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

// Selector de color de una camiseta ya resuelta dentro del combo — el color
// queda fijo por el Admin (nunca lo elige el cliente al comprar, ver
// ComboPurchasePanel.tsx, que no cambia: sigue sin selector de color). Solo
// se renderiza para slots 'valid' (una referencia inválida/pendiente/
// duplicada no tiene colores que mostrar todavía). Reutiliza
// components/ui/ColorSelector.tsx tal cual (mismo componente que usa el
// detalle de producto y BulkVariantsPicker) en modo selección única: el
// admin puede tener como máximo un color elegido a la vez para esta
// camiseta de este combo.
function TshirtColorPicker({ slot, onSelectColor }: { slot: ReferenceSlot; onSelectColor: (color: string) => void }) {
  if (slot.status !== 'valid') return null

  return (
    <div className="pl-1 flex flex-col gap-2">
      <p className="text-xs font-medium text-gray-600 dark:text-gray-400">
        Color de &quot;{slot.resolvedName}&quot; <span className="text-red-600 dark:text-red-400">*</span>
      </p>
      {slot.colorsLoading ? (
        <p className="text-xs text-gray-400 dark:text-gray-500 flex items-center gap-1.5">
          <Loader2 size={12} className="animate-spin" /> Cargando colores disponibles...
        </p>
      ) : slot.colors.length === 0 ? (
        <p className="text-xs text-red-600 dark:text-red-400 flex items-center gap-1.5">
          <X size={12} /> Esta camiseta no tiene ningún color configurado — no se puede incluir en el combo.
        </p>
      ) : (
        <>
          <ColorSelector colors={slot.colors} isSelected={(color) => color === slot.selectedColor} onSelect={onSelectColor} />
          {!slot.selectedColor && (
            <p className="text-xs text-red-600 dark:text-red-400 flex items-center gap-1.5">
              <X size={12} /> Selecciona un color para esta camiseta.
            </p>
          )}
        </>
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
      const capItems = capSlots.resolvedItems.map(({ id, quantity }) => ({ id, quantity }))

      if (tshirtSlots.hasBlockingIssues || capSlots.hasBlockingIssues) {
        return {
          tshirtItems: [],
          capItems: [],
          sizes,
          isValid: false,
          errorMessage: 'Hay referencias de productos inválidas, duplicadas o pendientes de validar',
        }
      }

      // Validación de color, camiseta por camiseta (mismo criterio que
      // validateTshirtItemColors en admin_combos_actions.ts, la versión de
      // servidor de esta misma regla): nunca se guarda un item sin color
      // real elegido — ver TshirtColorPicker más abajo para la UI de cada
      // caso.
      const validTshirtSlots = tshirtSlots.slots.filter((slot) => slot.status === 'valid')

      if (validTshirtSlots.some((slot) => slot.colorsLoading)) {
        return {
          tshirtItems: [],
          capItems: [],
          sizes,
          isValid: false,
          errorMessage: 'Espera a que terminen de cargar los colores de las camisetas incluidas',
        }
      }

      const tshirtWithoutColors = validTshirtSlots.find((slot) => slot.colors.length === 0)
      if (tshirtWithoutColors) {
        return {
          tshirtItems: [],
          capItems: [],
          sizes,
          isValid: false,
          errorMessage: `"${tshirtWithoutColors.resolvedName}" no tiene ningún color configurado — no se puede incluir en el combo`,
        }
      }

      const tshirtMissingColor = validTshirtSlots.find((slot) => !slot.selectedColor)
      if (tshirtMissingColor) {
        return {
          tshirtItems: [],
          capItems: [],
          sizes,
          isValid: false,
          errorMessage: `Selecciona un color para "${tshirtMissingColor.resolvedName}"`,
        }
      }

      const tshirtItems = tshirtSlots.resolvedItems.map(({ id, quantity, color }) => ({ id, quantity, color }))

      if (tshirtItems.length === 0 && capItems.length === 0) {
        return {
          tshirtItems: [],
          capItems: [],
          sizes,
          isValid: false,
          errorMessage: 'Agrega al menos una camiseta o gorra al combo',
        }
      }

      if (tshirtItems.length > 0 && sizes.length === 0) {
        return {
          tshirtItems,
          capItems,
          sizes,
          isValid: false,
          errorMessage: 'Selecciona al menos una talla para las camisetas del combo',
        }
      }

      return {
        tshirtItems,
        capItems,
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
        <div className="flex flex-col gap-4">
          {tshirtSlots.slots.map((slot) => (
            <div key={slot.key} className="flex flex-col gap-2">
              <ReferenceSlotRow
                slot={slot}
                placeholder="MDC-0001"
                onChange={(value) => tshirtSlots.updateSlot(slot.key, value)}
                onRemove={() => tshirtSlots.removeSlot(slot.key)}
              />
              <TshirtColorPicker slot={slot} onSelectColor={(color) => tshirtSlots.setColor(slot.key, color)} />
            </div>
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
