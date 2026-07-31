'use client'

import { Fragment, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Pencil, Plus, Trash2, GripVertical } from 'lucide-react'
import { DndContext, closestCenter, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import type { Category } from '@/types/database'
import { toggleCategoryActiveAction, deleteCategoryAction, reorderCategoriesAction } from '@/lib/actions/admin_categories_actions'
import { useDragReorder } from '@/lib/hooks/useDragReorder'
import CategoryForm from './CategoryForm'
import ConfirmDialog from './ConfirmDialog'
import FormAlert from './FormAlert'
import SeoManageButton from './SeoManageButton'
import SortableRow from './SortableRow'

type CategoryListProps = {
  categories: Category[]
}

export default function CategoryList({ categories }: CategoryListProps) {
  const router = useRouter()
  const [creating, setCreating] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [isPending, startTransition] = useTransition()

  const { items, handleDragEnd, error: reorderError } = useDragReorder(categories, reorderCategoriesAction)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }))

  const categoryToDelete = items.find((c) => c.id === confirmDeleteId) ?? null

  function handleToggleActive(category: Category) {
    setError('')
    setPendingId(category.id)
    startTransition(async () => {
      const result = await toggleCategoryActiveAction(category.id, !category.active)
      setPendingId(null)
      if (result.error) setError(result.error)
      else router.refresh()
    })
  }

  function handleDelete() {
    if (!categoryToDelete) return
    setError('')
    startTransition(async () => {
      const result = await deleteCategoryAction(categoryToDelete.id)
      if (result.error) {
        setError(result.error)
        setConfirmDeleteId(null)
        return
      }
      setConfirmDeleteId(null)
      router.refresh()
    })
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Colecciones</h1>
        {!creating && (
          <button
            type="button"
            onClick={() => { setCreating(true); setEditingId(null) }}
            className="flex items-center gap-2 bg-black text-white px-4 py-2 rounded-lg text-sm hover:bg-gray-800 transition"
          >
            <Plus size={16} />
            Nueva colección
          </button>
        )}
      </div>

      {error && <FormAlert error={error} />}
      {reorderError && <FormAlert error={reorderError} />}

      {creating && <CategoryForm mode="create" onDone={() => setCreating(false)} />}

      {items.length === 0 ? (
        <div className="bg-white rounded-2xl border px-6 py-12 text-center text-gray-400">
          No hay colecciones aún
        </div>
      ) : (
        <div className="bg-white rounded-2xl border overflow-hidden">
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={items.map((c) => c.id)} strategy={verticalListSortingStrategy}>
              <table className="w-full text-sm">
                <thead className="border-b bg-gray-50">
                  <tr>
                    <th className="text-left px-6 py-4 font-medium text-gray-500 w-8"></th>
                    <th className="text-left px-6 py-4 font-medium text-gray-500">Orden</th>
                    <th className="text-left px-6 py-4 font-medium text-gray-500">Nombre</th>
                    <th className="text-left px-6 py-4 font-medium text-gray-500">Slug</th>
                    <th className="text-left px-6 py-4 font-medium text-gray-500">Camisetas</th>
                    <th className="text-left px-6 py-4 font-medium text-gray-500">Estado</th>
                    <th className="text-right px-6 py-4 font-medium text-gray-500">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((category, index) => (
                    <Fragment key={category.id}>
                      <SortableRow id={category.id}>
                        <td className="px-6 py-4 text-gray-300">
                          <GripVertical size={16} />
                        </td>
                        <td className="px-6 py-4 text-gray-600">{index + 1}</td>
                        <td className="px-6 py-4 font-medium">{category.name}</td>
                        <td className="px-6 py-4 text-gray-500">{category.slug}</td>
                        <td className="px-6 py-4 text-gray-600">{category.tshirt_count ?? 0}</td>
                        <td className="px-6 py-4">
                          <button
                            type="button"
                            onClick={() => handleToggleActive(category)}
                            disabled={pendingId === category.id}
                            className={`text-xs px-3 py-1 rounded-full transition disabled:opacity-50 ${
                              category.active
                                ? 'bg-green-50 text-green-700 hover:bg-green-100'
                                : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                            }`}
                          >
                            {category.active ? 'Activa' : 'Inactiva'}
                          </button>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex items-center justify-end gap-4">
                            <button
                              type="button"
                              onClick={() => { setEditingId(editingId === category.id ? null : category.id); setCreating(false) }}
                              className="flex items-center gap-1 text-gray-500 hover:text-black transition"
                            >
                              <Pencil size={14} />
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(category.id)}
                              disabled={(category.tshirt_count ?? 0) > 0}
                              title={
                                (category.tshirt_count ?? 0) > 0
                                  ? 'No se puede eliminar: tiene camisetas asociadas'
                                  : undefined
                              }
                              className="flex items-center gap-1 text-gray-500 hover:text-red-600 transition disabled:opacity-30 disabled:hover:text-gray-500 disabled:cursor-not-allowed"
                            >
                              <Trash2 size={14} />
                              Eliminar
                            </button>
                          </div>
                        </td>
                      </SortableRow>
                      {editingId === category.id && (
                        <tr className="border-b last:border-0">
                          <td colSpan={7} className="px-6 py-6 bg-gray-50">
                            <div className="flex flex-col gap-4">
                              <div>
                                <SeoManageButton
                                  entityType="category"
                                  entityId={category.id}
                                  name={category.name}
                                  slug={category.slug}
                                  metaTitle={category.meta_title}
                                  metaDescription={category.meta_description}
                                  seoAuto={category.seo_auto}
                                />
                              </div>
                              <CategoryForm mode="edit" category={category} onDone={() => setEditingId(null)} />
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </SortableContext>
          </DndContext>
        </div>
      )}

      <ConfirmDialog
        open={confirmDeleteId !== null}
        title={`Eliminar "${categoryToDelete?.name ?? ''}"`}
        description="Esta acción no se puede deshacer."
        confirmLabel="Eliminar"
        danger
        pending={isPending}
        onCancel={() => setConfirmDeleteId(null)}
        onConfirm={handleDelete}
      />
    </div>
  )
}
