'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { Category, Tag } from '@/types/database'
import { createTagAction, updateTagAction } from '@/lib/actions/admin_tags_actions'
import ChipMultiSelect from '@/components/ui/ChipMultiSelect'
import FormAlert from './FormAlert'

type TagFormProps =
  | { mode: 'create'; categories: Category[] }
  | { mode: 'edit'; tag: Tag; categories: Category[]; initialCategoryIds: string[] }

export default function TagForm(props: TagFormProps) {
  const { mode, categories } = props
  const initial = mode === 'edit' ? props.tag : null
  const router = useRouter()

  const [name, setName] = useState(initial?.name ?? '')
  const [slug, setSlug] = useState(initial?.slug ?? '')
  const [displayOrder, setDisplayOrder] = useState(String(initial?.display_order ?? ''))
  const [categoryIds, setCategoryIds] = useState<string[]>(
    mode === 'edit' ? props.initialCategoryIds : []
  )

  const [state, setState] = useState<{ error?: string; success?: string }>({})
  const [isPending, startTransition] = useTransition()

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setState({})

    const trimmedName = name.trim()
    if (!trimmedName) return setState({ error: 'El nombre es requerido' })

    if (displayOrder.trim() === '') return setState({ error: 'El orden de visualización es requerido' })
    const order = Number(displayOrder)
    if (Number.isNaN(order)) return setState({ error: 'El orden debe ser un número' })

    if (categoryIds.length === 0) return setState({ error: 'Selecciona al menos una categoría' })

    if (mode === 'create') {
      const formData = new FormData()
      formData.set('name', trimmedName)
      formData.set('display_order', displayOrder)
      categoryIds.forEach((id) => formData.append('category_ids', id))

      startTransition(async () => {
        const result = await createTagAction({}, formData)
        setState(result)
        if (!result.error) router.push('/admin/etiquetas')
      })
      return
    }

    const trimmedSlug = slug.trim()
    if (!trimmedSlug) return setState({ error: 'El slug es requerido' })

    const formData = new FormData()
    formData.set('id', initial!.id)
    formData.set('name', trimmedName)
    formData.set('slug', trimmedSlug)
    formData.set('display_order', displayOrder)
    categoryIds.forEach((id) => formData.append('category_ids', id))

    startTransition(async () => {
      const result = await updateTagAction({}, formData)
      setState(result)
      if (!result.error) {
        router.refresh()
        router.push('/admin/etiquetas')
      }
    })
  }

  return (
    <form onSubmit={handleSubmit} className="bg-white rounded-2xl border p-6 flex flex-col gap-5">
      <FormAlert error={state.error} success={state.success} />

      <div>
        <label className="block text-sm font-medium mb-2">Nombre</label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ej: Black & White"
          className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm"
        />
        {mode === 'create' && (
          <p className="text-xs text-gray-400 mt-2">
            El slug se genera automáticamente a partir del nombre.
          </p>
        )}
      </div>

      {mode === 'edit' && (
        <div>
          <label className="block text-sm font-medium mb-2">Slug</label>
          <input
            type="text"
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            placeholder="Ej: black-and-white"
            className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm"
          />
        </div>
      )}

      <div>
        <label className="block text-sm font-medium mb-2">Categorías</label>
        {categories.length === 0 ? (
          <p className="text-sm text-gray-400">
            No hay categorías creadas todavía. Crea una categoría antes de asignar esta etiqueta.
          </p>
        ) : (
          <ChipMultiSelect
            options={categories.map((category) => ({ id: category.id, label: category.name }))}
            selectedIds={categoryIds}
            onChange={setCategoryIds}
          />
        )}
        <p className="text-xs text-gray-400 mt-2">
          Obligatorio: una etiqueta debe pertenecer al menos a una categoría. Solo aparecerá en el menú y
          los filtros de las categorías seleccionadas.
        </p>
      </div>

      <div className="max-w-[220px]">
        <label className="block text-sm font-medium mb-2">Orden de visualización</label>
        <input
          type="number"
          value={displayOrder}
          onChange={(e) => setDisplayOrder(e.target.value)}
          placeholder="Ej: 1"
          className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm"
        />
        <p className="text-xs text-gray-400 mt-2">
          Debe ser único: controla la posición de la etiqueta en el menú y los filtros de la tienda.
        </p>
      </div>

      <div className="flex gap-3">
        <button
          type="submit"
          disabled={isPending}
          className="bg-black text-white px-5 py-3 rounded-lg hover:bg-gray-800 transition disabled:opacity-50 text-sm font-medium"
        >
          {isPending ? 'Guardando...' : mode === 'create' ? 'Crear etiqueta' : 'Guardar cambios'}
        </button>
        <button
          type="button"
          onClick={() => router.push('/admin/etiquetas')}
          disabled={isPending}
          className="border px-5 py-3 rounded-lg hover:bg-gray-50 transition text-sm disabled:opacity-50"
        >
          Cancelar
        </button>
      </div>
    </form>
  )
}
