'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { Category, Tag } from '@/types/database'
import { createTagAction, updateTagAction } from '@/lib/actions/admin_tags_actions'
import { slugify } from '@/lib/utils/slugify'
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
  // Mientras el admin no haya tocado el slug a mano, se recalcula en vivo a
  // partir del nombre (misma función slugify que usa el servidor al
  // guardar, para que la vista previa coincida exactamente con lo que se
  // va a persistir) — apenas lo edita directamente, deja de seguir al
  // nombre y queda tal cual lo escribió.
  const [slugTouched, setSlugTouched] = useState(false)
  const [categoryIds, setCategoryIds] = useState<string[]>(
    mode === 'edit' ? props.initialCategoryIds : []
  )

  const [state, setState] = useState<{ error?: string; success?: string }>({})
  const [isPending, startTransition] = useTransition()

  function handleNameChange(value: string) {
    setName(value)
    if (!slugTouched) setSlug(slugify(value))
  }

  function handleSlugChange(value: string) {
    setSlugTouched(true)
    setSlug(value)
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setState({})

    const trimmedName = name.trim()
    if (!trimmedName) return setState({ error: 'El nombre es requerido' })

    if (categoryIds.length === 0) return setState({ error: 'Selecciona al menos una colección' })

    if (mode === 'create') {
      const formData = new FormData()
      formData.set('name', trimmedName)
      const trimmedSlug = slug.trim()
      if (trimmedSlug) formData.set('slug', trimmedSlug)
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
    <form onSubmit={handleSubmit} className="bg-white dark:bg-gray-900 dark:border-gray-800 rounded-2xl border p-6 flex flex-col gap-5">
      <FormAlert error={state.error} success={state.success} />

      <div>
        <label className="block text-sm font-medium mb-2">Nombre</label>
        <input
          type="text"
          value={name}
          onChange={(e) => handleNameChange(e.target.value)}
          placeholder="Ej: Black & White"
          className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm bg-white dark:bg-gray-900 dark:border-gray-700 dark:text-gray-100 dark:focus:ring-gray-400"
        />
      </div>

      <div>
        <label className="block text-sm font-medium mb-2">Slug</label>
        <input
          type="text"
          value={slug}
          onChange={(e) => handleSlugChange(e.target.value)}
          placeholder="Ej: black-and-white"
          className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm bg-white dark:bg-gray-900 dark:border-gray-700 dark:text-gray-100 dark:focus:ring-gray-400"
        />
        <p className="text-xs text-gray-400 dark:text-gray-500 mt-2">
          Si lo dejas vacío, se genera automáticamente a partir del nombre.
        </p>
      </div>

      <div>
        <label className="block text-sm font-medium mb-2">Colecciones</label>
        {categories.length === 0 ? (
          <p className="text-sm text-gray-400 dark:text-gray-500">
            No hay colecciones creadas todavía. Crea una colección antes de asignar esta etiqueta.
          </p>
        ) : (
          <ChipMultiSelect
            options={categories.map((category) => ({ id: category.id, label: category.name }))}
            selectedIds={categoryIds}
            onChange={setCategoryIds}
          />
        )}
        <p className="text-xs text-gray-400 dark:text-gray-500 mt-2">
          Obligatorio: una etiqueta debe pertenecer al menos a una colección. Solo aparecerá en el menú y
          los filtros de las colecciones seleccionadas.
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
          className="border dark:border-gray-700 px-5 py-3 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 transition text-sm disabled:opacity-50"
        >
          Cancelar
        </button>
      </div>
    </form>
  )
}
