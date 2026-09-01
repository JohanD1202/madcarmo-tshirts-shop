'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  resolveProductReferenceAction,
  getTshirtVariantInventoryAction,
  getCapVariantInventoryAction,
} from '@/lib/actions/admin_combos_actions'
import type { TshirtVariantInventoryRow } from '@/lib/services/stock_service'

export type ReferenceSlotStatus = 'empty' | 'pending' | 'valid' | 'invalid' | 'duplicate' | 'made_to_order'

export type ReferenceSlot = {
  key: string
  input: string
  status: ReferenceSlotStatus
  resolvedId: string | null
  resolvedName: string | null
  // Referencia OFICIAL del producto resuelto (mayúsculas, ver
  // resolveProductReferenceAction) — distinta de `input` porque la
  // resolución es case-insensitive: el admin puede escribir "mdc-0001" y
  // esto guarda "MDC-0001". Usada por ComboForm.tsx para autogenerar la
  // Descripción del combo (ver lib/utils/combo_description.ts) con el
  // formato oficial "Nombre (REFERENCIA)".
  resolvedReference: string | null
  // Combos (distintos del que se está editando) que ya incluyen este
  // producto — puramente informativo, nunca bloquea el guardado (ver
  // resolveProductReferenceAction en admin_combos_actions.ts: una misma
  // camiseta/gorra puede pertenecer a varios combos a la vez).
  crossComboInfo: string | null
  // Colores reales de este producto (siempre [] para gorras, ver
  // resolveProductReferenceAction) — opciones del selector de color que
  // ComboProductsPicker.tsx muestra por cada camiseta resuelta.
  colors: string[]
  // Color que este Combo fija para esta camiseta (ver ComboTshirtItem.color)
  // — siempre null para slots de gorra. null = "sin configurar todavía",
  // nunca se autoselecciona en silencio salvo que `colors` tenga exactamente
  // una opción (ver resolveColor más abajo).
  selectedColor: string | null
  // true mientras se resuelve el inventario de un item YA existente al
  // editar un Combo (ver el useEffect de montaje más abajo) — distinto de
  // status==='pending' (que es la resolución de la referencia en sí).
  // Aplica tanto a camisetas (colores+tallas) como a gorras (su única
  // variante) desde que "Combos Armables" (ver
  // lib/combos/combo_draft_availability.ts) también necesita el inventario
  // real de las gorras, no solo el de las camisetas.
  colorsLoading: boolean
  // Inventario real (talla + color + disponible) de este producto — para
  // camisetas, todas sus variantes; para gorras, su única variante (size
  // 'U'). [] mientras no se haya resuelto todavía (colorsLoading=true o
  // status !== 'valid'). Usado por ComboProductsPicker.tsx para mostrar
  // "Inventario disponible" del color elegido, calcular la intersección de
  // "Tallas del Combo" entre todas las camisetas incluidas, y calcular
  // "Combos Armables" (camisetas y gorras) — ver
  // lib/combos/combo_draft_availability.ts.
  inventory: TshirtVariantInventoryRow[]
  // Color fijo de la gorra (cap.color) — null para camisetas, y para gorras
  // mientras el slot no está 'valid' todavía. Puramente informativo (ver
  // punto 8 de la tarea): nunca se envía como input editable.
  capColor: string | null
}

const DEBOUNCE_MS = 400

function emptySlot(input = ''): ReferenceSlot {
  return {
    key: crypto.randomUUID(),
    input,
    status: 'empty',
    resolvedId: null,
    resolvedName: null,
    resolvedReference: null,
    crossComboInfo: null,
    colors: [],
    selectedColor: null,
    colorsLoading: false,
    inventory: [],
    capColor: null,
  }
}

function formatCrossComboInfo(belongsToCombos: { name: string; reference: string }[]): string | null {
  if (belongsToCombos.length === 0) return null
  const list = belongsToCombos.map((combo) => `${combo.name} (${combo.reference})`).join(', ')
  return belongsToCombos.length === 1
    ? `Esta referencia ya pertenece al combo: ${list}`
    : `Esta referencia ya pertenece a los combos: ${list}`
}

// Color a dejar seleccionado dado un color previo (guardado o elegido a
// mano) y la lista de colores reales vigente: conserva `previous` si sigue
// siendo una opción válida (nunca se pisa en silencio una elección ya
// hecha), preselecciona automáticamente si hay una única opción posible
// (ver punto 2 de la tarea: "si existe un único color válido, puedes
// preseleccionarlo"), y en cualquier otro caso deja null — nunca elige uno
// arbitrariamente entre varias opciones.
export function resolveColor(previous: string | null, colors: string[]): string | null {
  if (previous && colors.includes(previous)) return previous
  return colors.length === 1 ? colors[0] : null
}

// Estado de los inputs de "Camisetas/Gorras incluidas" de
// ComboProductsPicker: cada slot = un input de referencia, validado en vivo
// (debounce) contra resolveProductReferenceAction sin exponer el catálogo
// completo (ver punto 2-3 de la tarea). Repetir la misma referencia en dos
// slots DE ESTE combo sí es un error (status 'duplicate', calculado acá
// mismo comparando resolvedId entre slots) — a diferencia de una versión
// anterior de este picker, ya no se interpreta como cantidad > 1. Que la
// referencia ya pertenezca a OTRO combo es un caso distinto y no bloquea
// (ver crossComboInfo).
export function useReferenceSlots(
  productType: 'tshirt' | 'cap',
  initialItems: { id: string; reference: string; name: string; color?: string | null }[],
  maxSlots: number,
  comboId?: string
) {
  const [rawSlots, setRawSlots] = useState<ReferenceSlot[]>(() =>
    initialItems.length > 0
      ? initialItems.map((item) => ({
          key: crypto.randomUUID(),
          input: item.reference,
          status: 'valid' as const,
          resolvedId: item.id,
          resolvedName: item.name,
          resolvedReference: item.reference,
          crossComboInfo: null,
          colors: [],
          // El color ya guardado se conserva de entrada (aunque `colors`
          // todavía esté vacío mientras el efecto de montaje lo confirma
          // contra tshirt_variants) — así el selector no parpadea a "sin
          // elegir" mientras carga.
          selectedColor: item.color ?? null,
          // Se resuelve para ambos tipos (ver useEffect de montaje más
          // abajo): camisetas necesitan sus colores reales, gorras
          // necesitan su inventario real para "Combos Armables".
          colorsLoading: true,
          inventory: [],
          // Una gorra tiene un único color fijo a nivel de producto, ya
          // embebido en el item inicial (ver ComboForm.tsx: initialCapItems
          // incluye `cap.color`) — a diferencia de camisetas, no hace falta
          // ninguna consulta async para conocerlo al editar un Combo.
          capColor: productType === 'cap' ? (item.color ?? null) : null,
        }))
      : [emptySlot()]
  )

  // Un timer de debounce por slot, indexado por key — permite que cada
  // input resuelva independientemente sin cancelar la validación de los
  // demás (ver "cada input funciona independientemente" en la tarea).
  const timers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map())

  // Inventario (colores + tallas + disponible, o para gorras su única
  // variante) de los items YA existentes (edición de un Combo): se resuelve
  // una sola vez al montar, en paralelo, sin bloquear el resto del picker —
  // reutiliza getTshirtVariantInventoryAction/getCapVariantInventoryAction
  // en vez de volver a pasar por resolveProductReferenceAction (que además
  // recalcularía belongsToCombos, innecesario para un item que ya está
  // confirmado en este combo). El color de una gorra ya viene embebido en
  // el item inicial (ver más arriba, `capColor`) — este efecto solo trae su
  // inventario real, necesario para "Combos Armables" (ver
  // lib/combos/combo_draft_availability.ts).
  const initialItemsRef = useRef(initialItems)
  useEffect(() => {
    const items = initialItemsRef.current
    if (items.length === 0) return

    let cancelled = false
    const fetchInventory = productType === 'tshirt' ? getTshirtVariantInventoryAction : getCapVariantInventoryAction

    void Promise.all(items.map((item) => fetchInventory(item.id).then((inventory) => ({ id: item.id, inventory })))).then((results) => {
      if (cancelled) return
      const inventoryById = new Map(results.map((r) => [r.id, r.inventory]))

      setRawSlots((prev) =>
        prev.map((slot) => {
          if (!slot.resolvedId || !inventoryById.has(slot.resolvedId)) return slot
          const inventory = inventoryById.get(slot.resolvedId) as TshirtVariantInventoryRow[]
          // Para gorras, `colors`/`selectedColor` no aplican (su color fijo
          // ya está en `capColor`, poblado desde el montaje) — solo se
          // actualiza el inventario.
          if (productType !== 'tshirt') return { ...slot, inventory, colorsLoading: false }
          const colors = Array.from(new Set(inventory.map((row) => row.color)))
          return { ...slot, colors, inventory, colorsLoading: false, selectedColor: resolveColor(slot.selectedColor, colors) }
        })
      )
    })

    return () => {
      cancelled = true
    }
  }, [productType])

  const updateSlot = useCallback(
    (key: string, rawValue: string) => {
      const existingTimer = timers.current.get(key)
      if (existingTimer) clearTimeout(existingTimer)

      const trimmed = rawValue.trim()

      if (!trimmed) {
        timers.current.delete(key)
        setRawSlots((prev) =>
          prev.map((slot) =>
            slot.key === key
              ? {
                  key,
                  input: rawValue,
                  status: 'empty',
                  resolvedId: null,
                  resolvedName: null,
                  resolvedReference: null,
                  crossComboInfo: null,
                  colors: [],
                  selectedColor: null,
                  colorsLoading: false,
                  inventory: [],
                  capColor: null,
                }
              : slot
          )
        )
        return
      }

      setRawSlots((prev) =>
        prev.map((slot) =>
          slot.key === key
            ? {
                key,
                input: rawValue,
                status: 'pending',
                resolvedId: null,
                resolvedName: null,
                resolvedReference: null,
                crossComboInfo: null,
                colors: [],
                selectedColor: null,
                colorsLoading: false,
                inventory: [],
                capColor: null,
              }
            : slot
        )
      )

      const timer = setTimeout(() => {
        void resolveProductReferenceAction(trimmed, productType, comboId).then((result) => {
          setRawSlots((prev) => {
            const current = prev.find((slot) => slot.key === key)
            // El input pudo seguir cambiando mientras la resolución estaba en
            // vuelo — si ya no coincide con lo que se resolvió, se descarta la
            // respuesta (evita pisar un estado más nuevo con uno viejo).
            if (!current || current.input.trim() !== trimmed) return prev

            return prev.map((slot) => {
              if (slot.key !== key) return slot

              // Producto Bajo Pedido: no puede agregarse a un combo. Slot
              // bloqueado (resolvedId null) con status propio para que
              // ComboProductsPicker muestre el mensaje amigable específico.
              if (result && result.madeToOrder) {
                return {
                  key,
                  input: slot.input,
                  status: 'made_to_order' as const,
                  resolvedId: null,
                  resolvedName: null,
                  resolvedReference: null,
                  crossComboInfo: null,
                  colors: [],
                  selectedColor: null,
                  colorsLoading: false,
                  inventory: [],
                  capColor: null,
                }
              }

              if (result) {
                return {
                  key,
                  input: slot.input,
                  status: 'valid' as const,
                  resolvedId: result.id,
                  resolvedName: result.name,
                  resolvedReference: result.reference,
                  crossComboInfo: formatCrossComboInfo(result.belongsToCombos),
                  colors: result.colors,
                  selectedColor: resolveColor(null, result.colors),
                  colorsLoading: false,
                  inventory: result.inventory,
                  capColor: result.capColor,
                }
              }

              return {
                key,
                input: slot.input,
                status: 'invalid' as const,
                resolvedId: null,
                resolvedName: null,
                resolvedReference: null,
                crossComboInfo: null,
                colors: [],
                selectedColor: null,
                colorsLoading: false,
                inventory: [],
                capColor: null,
              }
            })
          })
        })
      }, DEBOUNCE_MS)

      timers.current.set(key, timer)
    },
    [productType, comboId]
  )

  // Cambia el color fijado por este Combo para un slot de camiseta puntual
  // (ver selector de color en ComboProductsPicker.tsx) — nunca se llama para
  // slots de gorra (esa UI no renderiza ningún selector de color para
  // gorras).
  const setColor = useCallback((key: string, color: string) => {
    setRawSlots((prev) => prev.map((slot) => (slot.key === key ? { ...slot, selectedColor: color } : slot)))
  }, [])

  const addSlot = useCallback(() => {
    setRawSlots((prev) => (prev.length >= maxSlots ? prev : [...prev, emptySlot()]))
  }, [maxSlots])

  const removeSlot = useCallback((key: string) => {
    const timer = timers.current.get(key)
    if (timer) clearTimeout(timer)
    timers.current.delete(key)
    setRawSlots((prev) => (prev.length <= 1 ? prev.map((slot) => (slot.key === key ? emptySlot() : slot)) : prev.filter((slot) => slot.key !== key)))
  }, [])

  // Marca como 'duplicate' cualquier slot 'valid' cuyo resolvedId se repita
  // en otro slot 'valid' de este mismo hook — recalculado en cada render a
  // partir de rawSlots, así que reacciona a la resolución de CUALQUIER slot,
  // no solo el que acaba de cambiar.
  const slots = useMemo(() => {
    const counts = new Map<string, number>()
    rawSlots.forEach((slot) => {
      if (slot.status === 'valid' && slot.resolvedId) counts.set(slot.resolvedId, (counts.get(slot.resolvedId) ?? 0) + 1)
    })
    return rawSlots.map((slot) =>
      slot.status === 'valid' && slot.resolvedId && (counts.get(slot.resolvedId) ?? 0) > 1
        ? { ...slot, status: 'duplicate' as const }
        : slot
    )
  }, [rawSlots])

  const canAddMore = slots.length < maxSlots

  // Bloquea guardar mientras haya algún input a medio validar, inválido o
  // duplicado dentro de este combo — los vacíos se ignoran (son slots de
  // sobra que el admin no llenó). La validación de "color faltante/inválido"
  // vive en ComboProductsPicker.tsx (getData), que sí puede mensajear cuál
  // camiseta puntual quedó sin color — acá no se distingue caso por caso.
  const hasBlockingIssues = slots.some(
    (slot) => slot.status === 'pending' || slot.status === 'invalid' || slot.status === 'duplicate' || slot.status === 'made_to_order'
  )

  const resolvedItems = useMemo(
    () =>
      slots
        .filter((slot): slot is ReferenceSlot & { resolvedId: string } => slot.status === 'valid' && slot.resolvedId !== null)
        .map((slot) => ({
          id: slot.resolvedId,
          quantity: 1,
          color: slot.selectedColor,
          colors: slot.colors,
          colorsLoading: slot.colorsLoading,
          // Expuesto para que ComboProductsPicker.tsx pueda calcular "Combos
          // disponibles" (ver lib/combos/combo_draft_availability.ts) sin
          // volver a resolverlo — mismo inventario que ya usa
          // TshirtColorInventory/sizesForSlotColor.
          inventory: slot.inventory,
        })),
    [slots]
  )

  return { slots, updateSlot, setColor, addSlot, removeSlot, canAddMore, hasBlockingIssues, resolvedItems }
}
