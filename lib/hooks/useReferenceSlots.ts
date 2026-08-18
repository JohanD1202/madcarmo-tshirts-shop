'use client'

import { useCallback, useMemo, useRef, useState } from 'react'
import { resolveProductReferenceAction } from '@/lib/actions/admin_combos_actions'

export type ReferenceSlotStatus = 'empty' | 'pending' | 'valid' | 'invalid' | 'duplicate'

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
}

const DEBOUNCE_MS = 400

function emptySlot(input = ''): ReferenceSlot {
  return { key: crypto.randomUUID(), input, status: 'empty', resolvedId: null, resolvedName: null, resolvedReference: null, crossComboInfo: null }
}

function formatCrossComboInfo(belongsToCombos: { name: string; reference: string }[]): string | null {
  if (belongsToCombos.length === 0) return null
  const list = belongsToCombos.map((combo) => `${combo.name} (${combo.reference})`).join(', ')
  return belongsToCombos.length === 1
    ? `Esta referencia ya pertenece al combo: ${list}`
    : `Esta referencia ya pertenece a los combos: ${list}`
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
  initialItems: { id: string; reference: string; name: string }[],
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
        }))
      : [emptySlot()]
  )

  // Un timer de debounce por slot, indexado por key — permite que cada
  // input resuelva independientemente sin cancelar la validación de los
  // demás (ver "cada input funciona independientemente" en la tarea).
  const timers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map())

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
              ? { key, input: rawValue, status: 'empty', resolvedId: null, resolvedName: null, resolvedReference: null, crossComboInfo: null }
              : slot
          )
        )
        return
      }

      setRawSlots((prev) =>
        prev.map((slot) =>
          slot.key === key
            ? { key, input: rawValue, status: 'pending', resolvedId: null, resolvedName: null, resolvedReference: null, crossComboInfo: null }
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

            return prev.map((slot) =>
              slot.key === key
                ? result
                  ? {
                      key,
                      input: slot.input,
                      status: 'valid',
                      resolvedId: result.id,
                      resolvedName: result.name,
                      resolvedReference: result.reference,
                      crossComboInfo: formatCrossComboInfo(result.belongsToCombos),
                    }
                  : { key, input: slot.input, status: 'invalid', resolvedId: null, resolvedName: null, resolvedReference: null, crossComboInfo: null }
                : slot
            )
          })
        })
      }, DEBOUNCE_MS)

      timers.current.set(key, timer)
    },
    [productType, comboId]
  )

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
  // sobra que el admin no llenó).
  const hasBlockingIssues = slots.some((slot) => slot.status === 'pending' || slot.status === 'invalid' || slot.status === 'duplicate')

  const resolvedItems = useMemo(
    () =>
      slots
        .filter((slot): slot is ReferenceSlot & { resolvedId: string } => slot.status === 'valid' && slot.resolvedId !== null)
        .map((slot) => ({ id: slot.resolvedId, quantity: 1 })),
    [slots]
  )

  return { slots, updateSlot, addSlot, removeSlot, canAddMore, hasBlockingIssues, resolvedItems }
}
