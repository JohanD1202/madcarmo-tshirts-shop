'use client'

import { useState, useTransition } from 'react'
import type { DragEndEvent } from '@dnd-kit/core'
import { arrayMove } from '@dnd-kit/sortable'

type WithId = { id: string }

// Reordenamiento drag & drop con persistencia optimista: al soltar, la lista
// local se reordena de inmediato (sin esperar la respuesta del servidor) y
// la mutación se dispara en segundo plano — sin botón "Guardar". Compartido
// por CategoryList y TagList (mismo patrón: se arrastra la fila completa).
export function useDragReorder<T extends WithId>(
  initialItems: T[],
  persist: (orderedIds: string[]) => Promise<{ error?: string }>
) {
  const [items, setItems] = useState(initialItems)
  // Ajuste de estado durante el render (no en un useEffect, ver
  // https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes):
  // si el padre vuelve a renderizar con datos frescos del servidor
  // (revalidatePath tras crear/editar/eliminar), sincroniza el estado local.
  const [prevInitialItems, setPrevInitialItems] = useState(initialItems)
  if (initialItems !== prevInitialItems) {
    setPrevInitialItems(initialItems)
    setItems(initialItems)
  }

  const [error, setError] = useState('')
  const [isPending, startTransition] = useTransition()

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    if (!over || active.id === over.id) return

    const oldIndex = items.findIndex((item) => item.id === active.id)
    const newIndex = items.findIndex((item) => item.id === over.id)
    if (oldIndex === -1 || newIndex === -1) return

    const reordered = arrayMove(items, oldIndex, newIndex)
    setItems(reordered)
    setError('')

    startTransition(async () => {
      const result = await persist(reordered.map((item) => item.id))
      if (result.error) setError(result.error)
    })
  }

  return { items, handleDragEnd, error, isPending }
}
