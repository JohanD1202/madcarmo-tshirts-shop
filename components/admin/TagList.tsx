'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Pencil, GripVertical } from 'lucide-react'
import { DndContext, closestCenter, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import type { Tag } from '@/types/database'
import { reorderTagsAction, toggleTagActiveAction } from '@/lib/actions/admin_tags_actions'
import { useDragReorder } from '@/lib/hooks/useDragReorder'
import DeleteTagButton from './DeleteTagButton'
import FormAlert from './FormAlert'
import SortableRow from './SortableRow'

type TagListProps = {
  tags: Tag[]
}

export default function TagList({ tags }: TagListProps) {
  const router = useRouter()
  const { items, handleDragEnd, error: reorderError } = useDragReorder(tags, reorderTagsAction)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }))
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [, startTransition] = useTransition()

  function handleToggleActive(tag: Tag) {
    setError('')
    setPendingId(tag.id)
    startTransition(async () => {
      const result = await toggleTagActiveAction(tag.id, !tag.active)
      setPendingId(null)
      if (result.error) setError(result.error)
      else router.refresh()
    })
  }

  if (items.length === 0) {
    return (
      <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 px-6 py-12 text-center text-gray-400 dark:text-gray-500">
        No hay etiquetas aún
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {error && <FormAlert error={error} />}
      {reorderError && <FormAlert error={reorderError} />}

      <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 overflow-hidden">
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={items.map((tag) => tag.id)} strategy={verticalListSortingStrategy}>
            <table className="w-full text-sm">
              <thead className="border-b dark:border-gray-800 bg-gray-50 dark:bg-gray-800">
                <tr>
                  <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400 w-8"></th>
                  <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Orden</th>
                  <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Nombre</th>
                  <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Slug</th>
                  <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Camisetas</th>
                  <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Estado</th>
                  <th className="text-right px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {items.map((tag, index) => (
                  <SortableRow key={tag.id} id={tag.id}>
                    <td className="px-6 py-4 text-gray-300 dark:text-gray-600">
                      <GripVertical size={16} />
                    </td>
                    <td className="px-6 py-4 text-gray-600 dark:text-gray-400">{index + 1}</td>
                    <td className="px-6 py-4 font-medium">{tag.name}</td>
                    <td className="px-6 py-4 text-gray-500 dark:text-gray-400">{tag.slug}</td>
                    <td className="px-6 py-4 text-gray-600 dark:text-gray-400">{tag.tshirt_count ?? 0}</td>
                    <td className="px-6 py-4">
                      <button
                        type="button"
                        onClick={() => handleToggleActive(tag)}
                        disabled={pendingId === tag.id}
                        className={`text-xs px-3 py-1 rounded-full transition disabled:opacity-50 ${
                          tag.active
                            ? 'bg-green-50 dark:bg-green-950/40 text-green-700 dark:text-green-400 hover:bg-green-100 dark:hover:bg-green-950/70'
                            : 'bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'
                        }`}
                      >
                        {tag.active ? 'Activa' : 'Inactiva'}
                      </button>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center justify-end gap-4">
                        <Link
                          href={`/admin/etiquetas/${tag.id}`}
                          className="flex items-center gap-1 text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-gray-100 transition"
                        >
                          <Pencil size={14} />
                          Editar
                        </Link>
                        <DeleteTagButton id={tag.id} name={tag.name} tshirtCount={tag.tshirt_count ?? 0} capCount={tag.cap_count ?? 0} />
                      </div>
                    </td>
                  </SortableRow>
                ))}
              </tbody>
            </table>
          </SortableContext>
        </DndContext>
      </div>
    </div>
  )
}
