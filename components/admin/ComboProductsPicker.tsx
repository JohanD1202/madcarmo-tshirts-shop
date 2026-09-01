'use client'

import { forwardRef, useEffect, useImperativeHandle, useMemo, useState } from 'react'
import { Check, Info, Loader2, Plus, X } from 'lucide-react'
import { SIZE_ORDER } from '@/lib/constants/size_order'
import SizeSelector from '@/components/ui/SizeSelector'
import ColorSelector from '@/components/ui/ColorSelector'
import { useReferenceSlots, type ReferenceSlot } from '@/lib/hooks/useReferenceSlots'
import { computeDraftComboAvailability, type DraftComboAvailability } from '@/lib/combos/combo_draft_availability'

// Tallas reales (existencia, no solo stock > 0) de una camiseta ya resuelta
// para un color puntual — [] si el color todavía no se eligió, o si el
// inventario de esa camiseta no ha terminado de cargar (ver
// ReferenceSlot.colorsLoading). Base tanto de "Inventario disponible"
// (TshirtColorInventory) como de la intersección de "Tallas del Combo" más
// abajo (eligibleSizes): una única fuente de verdad para "qué tallas existen
// de verdad para este color".
function sizesForSlotColor(slot: ReferenceSlot): { size: string; available: number | null; isManaged: boolean }[] {
  if (slot.status !== 'valid' || !slot.selectedColor) return []
  return slot.inventory
    .filter((row) => row.color === slot.selectedColor)
    .sort((a, b) => SIZE_ORDER.indexOf(a.size as (typeof SIZE_ORDER)[number]) - SIZE_ORDER.indexOf(b.size as (typeof SIZE_ORDER)[number]))
}

// `color` significa cosas distintas según el tipo de producto: para una
// camiseta es el color que el Admin FIJÓ para este combo (ComboTshirtItem.
// color, editable — ver TshirtColorPicker más abajo); para una gorra es su
// único color real de producto (cap.color, informativo/no editable — ver
// CapColorInfo). Se deja opcional acá en vez de crear un tipo aparte para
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
  // Notifica en vivo el resultado de "Combos Armables" (ver
  // lib/combos/combo_draft_availability.ts) — el campo de solo lectura vive
  // en ComboForm.tsx (justo antes de Descripción), no acá, así que se
  // reporta hacia arriba igual que onItemsChange.
  onAvailabilityChange?: (result: DraftComboAvailability) => void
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
  productNoun,
}: {
  slot: ReferenceSlot
  onChange: (value: string) => void
  onRemove: () => void
  placeholder: string
  // 'camiseta' | 'gorra' — usado en el mensaje de "Bajo Pedido".
  productNoun: string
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
        {(slot.status === 'invalid' || slot.status === 'duplicate' || slot.status === 'made_to_order') && (
          <X size={16} className="text-red-600 dark:text-red-400 shrink-0" />
        )}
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
      {slot.status === 'made_to_order' && (
        <p className="text-xs text-red-600 dark:text-red-400 flex items-center gap-1.5">
          <X size={12} /> Esta {productNoun} es Bajo Pedido y no puede agregarse a un combo.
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

// Inventario real (talla + disponible) del color elegido para esta camiseta
// — texto plano, de solo lectura, siempre en orden XS→S→M→L→XL→XXL (ver
// sizesForSlotColor). Se actualiza solo (nueva talla/nuevo número) al
// cambiar de color porque lee directamente `slot.inventory`/
// `slot.selectedColor`, ya recalculados por useReferenceSlots — ningún
// estado propio acá. Incluye las tallas con 0 unidades a propósito (existen
// de verdad para este color, solo están agotadas — distinto de una talla
// que no existe para nada, que ni aparece en esta lista). `available=null`
// (variante nunca gestionada en Admin -> Stock) se muestra como "No
// gestionado", mismo criterio que StockTable.tsx, en vez de inventarse un
// 0.
// Bloque visual reutilizable de "Inventario disponible" (etiqueta + lista
// talla/disponible) — extraído de lo que antes era el cuerpo de
// TshirtColorInventory para que CapInventory (más abajo) muestre exactamente
// el mismo estilo y comportamiento para gorras, sin duplicar el JSX/clases.
// `available=null` (variante nunca gestionada en Admin -> Stock) se muestra
// como "No gestionado", mismo criterio que StockTable.tsx, en vez de
// inventarse un 0.
function InventoryList({ rows }: { rows: { size: string; available: number | null; isManaged: boolean }[] }) {
  if (rows.length === 0) return null

  return (
    <div className="pl-1 flex flex-col gap-1">
      <p className="text-xs font-medium text-gray-600 dark:text-gray-400">Inventario disponible</p>
      <ul className="text-xs text-gray-500 dark:text-gray-400 flex flex-col gap-0.5">
        {rows.map((row) => (
          <li key={row.size}>
            {row.size} · {row.isManaged ? `${row.available} unidades` : 'No gestionado'}
          </li>
        ))}
      </ul>
    </div>
  )
}

// Inventario real (talla + disponible) del color elegido para esta camiseta
// — texto plano, de solo lectura, siempre en orden XS→S→M→L→XL→XXL (ver
// sizesForSlotColor). Se actualiza solo (nueva talla/nuevo número) al
// cambiar de color porque lee directamente `slot.inventory`/
// `slot.selectedColor`, ya recalculados por useReferenceSlots — ningún
// estado propio acá. Incluye las tallas con 0 unidades a propósito (existen
// de verdad para este color, solo están agotadas — distinto de una talla
// que no existe para nada, que ni aparece en esta lista).
function TshirtColorInventory({ slot }: { slot: ReferenceSlot }) {
  if (slot.status !== 'valid' || !slot.selectedColor || slot.colorsLoading) return null

  return <InventoryList rows={sizesForSlotColor(slot)} />
}

// Copia exacta del criterio de TshirtColorInventory, para la única variante
// de una gorra ya resuelta (slot.inventory, ver getCapVariantInventory) —
// reutiliza InventoryList (mismo componente/estilo/comportamiento que
// camisetas), sin selector de color de por medio: una gorra no tiene
// ambigüedad de color, `slot.inventory` ya trae su única fila real.
function CapInventory({ slot }: { slot: ReferenceSlot }) {
  if (slot.status !== 'valid' || slot.colorsLoading) return null

  return <InventoryList rows={slot.inventory} />
}

// Color fijo de una gorra ya resuelta (cap.color) — puramente informativo
// (ver punto 8 de la tarea "Inventario para combos": una gorra tiene un
// único color, nunca se elige nada acá). Reutiliza ColorSelector.tsx tal
// cual (mismo círculo relleno que TshirtColorPicker) con `onSelect` en
// no-op: sigue siendo un botón por consistencia visual, pero clickearlo no
// cambia nada — el color de una gorra no es editable desde este formulario.
function CapColorInfo({ slot }: { slot: ReferenceSlot }) {
  if (slot.status !== 'valid' || !slot.capColor) return null

  return (
    <div className="pl-1 flex flex-col gap-2">
      <p className="text-xs font-medium text-gray-600 dark:text-gray-400">Color</p>
      <ColorSelector colors={[slot.capColor]} isSelected={() => true} onSelect={() => {}} />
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
  { initialTshirtItems, initialCapItems, initialSizes, comboId, onItemsChange, onAvailabilityChange },
  ref
) {
  const tshirtSlots = useReferenceSlots('tshirt', initialTshirtItems, MAX_SLOTS, comboId)
  const capSlots = useReferenceSlots('cap', initialCapItems, MAX_SLOTS, comboId)
  const [sizes, setSizes] = useState<string[]>(initialSizes)

  function toggleSize(s: string) {
    setSizes((prev) => (prev.includes(s) ? prev.filter((existing) => existing !== s) : [...prev, s]))
  }

  // Tallas elegibles para "Tallas del Combo": la intersección de las tallas
  // que EXISTEN de verdad (sizesForSlotColor, con o sin stock) para cada
  // camiseta+color incluida — ver punto 3/4 de la tarea. `null` = todavía no
  // se puede calcular (alguna camiseta sigue cargando su inventario), para
  // no confundirlo con `[]` = ya se calculó y no hay ninguna talla en común.
  // Recalculado en cada render a partir de tshirtSlots.slots, así que
  // reacciona a agregar/quitar una camiseta, cambiar su referencia o cambiar
  // su color — exactamente los disparadores que pide el punto 7 de la tarea.
  const validTshirtSlots = tshirtSlots.slots.filter((slot) => slot.status === 'valid')
  const eligibleSizes = useMemo(() => {
    if (validTshirtSlots.length === 0) return []
    if (validTshirtSlots.some((slot) => slot.colorsLoading)) return null

    const sizeSets = validTshirtSlots.map((slot) => new Set(sizesForSlotColor(slot).map((row) => row.size)))
    return (SIZE_ORDER as readonly string[]).filter((size) => sizeSets.every((set) => set.has(size)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tshirtSlots.slots])

  // Tallas efectivamente seleccionadas = `sizes` (todo lo que el Admin
  // clickeó alguna vez) recortado a lo que sigue siendo elegible AHORA (ver
  // eligibleSizes) — derivado en cada render en vez de podar `sizes` con un
  // efecto: así una talla que dejó de ser válida (cambió el color, se quitó
  // una camiseta, etc.) desaparece sola de la UI y de getData() sin
  // necesidad de un setState adicional (ver punto 7 de la tarea). Mientras
  // `eligibleSizes` es `null` (inventario todavía cargando) no se muestra
  // ninguna como seleccionada — evita un parpadeo "seleccionada" -> "no
  // elegible" apenas termina de cargar.
  // Envuelto en useMemo (además del motivo de arriba) para que
  // draftAvailability (ver más abajo) tenga una dependencia estable en vez
  // de un array nuevo en cada render.
  const selectedSizes = useMemo(
    () => (eligibleSizes === null ? [] : sizes.filter((s) => eligibleSizes.includes(s))),
    [sizes, eligibleSizes]
  )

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

  // "Combos Armables" (ver lib/combos/combo_draft_availability.ts):
  // recalculado a partir de los mismos `resolvedItems` que ya usa
  // getData() más abajo (id/color/inventario/estado de carga por
  // camiseta/gorra) y de `selectedSizes` (tallas del combo efectivamente
  // elegidas) — reacciona solo a esas dependencias, así que se actualiza
  // ante cualquiera de los disparadores pedidos (agregar/quitar
  // camiseta/gorra, cambiar color, cambiar talla del combo, o que termine
  // de cargar el inventario real de algún componente).
  const draftAvailability = useMemo(
    () =>
      computeDraftComboAvailability(
        tshirtSlots.resolvedItems.map((item) => ({
          quantity: item.quantity,
          color: item.color,
          inventory: item.inventory,
          loading: item.colorsLoading,
        })),
        capSlots.resolvedItems.map((item) => ({
          quantity: item.quantity,
          color: null,
          inventory: item.inventory,
          loading: item.colorsLoading,
        })),
        selectedSizes
      ),
    [tshirtSlots.resolvedItems, capSlots.resolvedItems, selectedSizes]
  )

  useEffect(() => {
    onAvailabilityChange?.(draftAvailability)
  }, [draftAvailability, onAvailabilityChange])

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
      // caso. Reutiliza `validTshirtSlots` calculado arriba (mismo array en
      // cada render, ver eligibleSizes) en vez de recalcularlo acá.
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

      // Refuerzo de "Tallas del Combo" contra el inventario real (ver
      // eligibleSizes/selectedSizes más arriba y punto 4/5/12 de la tarea)
      // — en la práctica SizeSelector ya impide elegir/mantener una talla no
      // elegible (deshabilitada + tachada, ver render más abajo, y
      // `selectedSizes` ya descarta cualquier selección vieja que dejó de
      // ser válida), pero se revalida acá igual como defensa en profundidad
      // antes de construir el payload de guardado.
      if (tshirtItems.length > 0) {
        if (eligibleSizes === null) {
          return {
            tshirtItems,
            capItems,
            sizes: selectedSizes,
            isValid: false,
            errorMessage: 'Espera a que termine de cargar el inventario de las camisetas incluidas',
          }
        }

        if (eligibleSizes.length === 0) {
          return {
            tshirtItems,
            capItems,
            sizes: selectedSizes,
            isValid: false,
            errorMessage: 'No existe ninguna talla en común entre las camisetas incluidas en el combo',
          }
        }

        if (selectedSizes.length === 0) {
          return {
            tshirtItems,
            capItems,
            sizes: selectedSizes,
            isValid: false,
            errorMessage: 'Selecciona al menos una talla para las camisetas del combo',
          }
        }
      }

      return {
        tshirtItems,
        capItems,
        sizes: selectedSizes,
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
                productNoun="camiseta"
                onChange={(value) => tshirtSlots.updateSlot(slot.key, value)}
                onRemove={() => tshirtSlots.removeSlot(slot.key)}
              />
              <TshirtColorPicker slot={slot} onSelectColor={(color) => tshirtSlots.setColor(slot.key, color)} />
              <TshirtColorInventory slot={slot} />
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
            Selecciona una, varias o todas — aplican a todas las camisetas incluidas en este combo. Una talla tachada
            no existe para alguna de las camisetas/colores elegidos.
          </p>
          {eligibleSizes === null ? (
            <p className="text-xs text-gray-400 dark:text-gray-500 flex items-center gap-1.5 mb-2">
              <Loader2 size={12} className="animate-spin" /> Cargando inventario de las camisetas incluidas...
            </p>
          ) : (
            eligibleSizes.length === 0 && (
              <p className="text-xs text-red-600 dark:text-red-400 flex items-center gap-1.5 mb-2">
                <X size={12} /> No existe ninguna talla en común entre las camisetas incluidas en el combo.
              </p>
            )
          )}
          <SizeSelector
            sizes={SIZE_ORDER}
            isSelected={(s) => selectedSizes.includes(s)}
            onSelect={toggleSize}
            isDisabled={(s) => eligibleSizes === null || !eligibleSizes.includes(s)}
          />
        </div>
      )}

      <div>
        <h3 className="font-semibold mb-1">Gorras incluidas</h3>
        <p className="text-xs text-gray-400 dark:text-gray-500 mb-3">
          Escribe la referencia exacta de cada gorra (ej: MDCG-0001). Máximo {MAX_SLOTS}.
        </p>
        <div className="flex flex-col gap-2">
          {capSlots.slots.map((slot) => (
            <div key={slot.key} className="flex flex-col gap-2">
              <ReferenceSlotRow
                slot={slot}
                placeholder="MDCG-0001"
                productNoun="gorra"
                onChange={(value) => capSlots.updateSlot(slot.key, value)}
                onRemove={() => capSlots.removeSlot(slot.key)}
              />
              <CapColorInfo slot={slot} />
              <CapInventory slot={slot} />
            </div>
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
