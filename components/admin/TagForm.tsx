'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { Category, ProductType, Tag } from '@/types/database'
import { createTagAction, updateTagAction } from '@/lib/actions/admin_tags_actions'
import ChipMultiSelect from '@/components/ui/ChipMultiSelect'
import FormAlert from './FormAlert'

const PRODUCT_TYPE_OPTIONS: { id: ProductType; label: string }[] = [
  { id: 'tshirt', label: 'Camisetas' },
  { id: 'cap', label: 'Gorras' },
  { id: 'both', label: 'Ambas' },
]

type TagFormProps =
  | { mode: 'create'; categories: Category[] }
  | { mode: 'edit'; tag: Tag; categories: Category[]; initialCategoryIds: string[] }

// Colecciones cuyo product_type es compatible con el product_type elegido
// para la etiqueta: 'tshirt'/'cap' solo aceptan colecciones del mismo tipo
// o 'both'; 'both' acepta cualquier colección. Mismo criterio que se usa
// en el admin de Gorras/Camisetas para decidir qué colecciones ofrecer.
function categoriesForProductType(categories: Category[], productType: ProductType | null): Category[] {
  if (!productType) return []
  if (productType === 'both') return categories
  return categories.filter((category) => category.product_type === productType || category.product_type === 'both')
}

export default function TagForm(props: TagFormProps) {
  const { mode, categories } = props
  const initial = mode === 'edit' ? props.tag : null
  const router = useRouter()

  const [name, setName] = useState(initial?.name ?? '')
  const [productTypeIds, setProductTypeIds] = useState<string[]>(initial ? [initial.product_type] : [])
  const [categoryIds, setCategoryIds] = useState<string[]>(
    mode === 'edit' ? props.initialCategoryIds : []
  )

  const [state, setState] = useState<{ error?: string; success?: string }>({})
  const [isPending, startTransition] = useTransition()

  const selectedProductType = (productTypeIds[0] as ProductType | undefined) ?? null
  const visibleCategories = useMemo(
    () => categoriesForProductType(categories, selectedProductType),
    [categories, selectedProductType]
  )

  function handleProductTypeChange(ids: string[]) {
    setProductTypeIds(ids)
    // Cambiar el tipo de producto puede dejar seleccionada una colección que
    // ya no aplica (ej. una colección solo de Gorras tras pasar a
    // Camisetas) — se descarta para no enviar una asociación sin sentido.
    const nextProductType = (ids[0] as ProductType | undefined) ?? null
    const stillVisible = new Set(categoriesForProductType(categories, nextProductType).map((c) => c.id))
    setCategoryIds((prev) => prev.filter((id) => stillVisible.has(id)))
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setState({})

    const trimmedName = name.trim()
    if (!trimmedName) return setState({ error: 'El nombre es requerido' })

    if (!selectedProductType) return setState({ error: 'Selecciona un tipo de producto' })

    if (categoryIds.length === 0) return setState({ error: 'Selecciona al menos una colección' })

    if (mode === 'create') {
      const formData = new FormData()
      formData.set('name', trimmedName)
      formData.set('product_type', selectedProductType)
      categoryIds.forEach((id) => formData.append('category_ids', id))

      startTransition(async () => {
        const result = await createTagAction({}, formData)
        setState(result)
        if (!result.error) router.push('/admin/etiquetas')
      })
      return
    }

    const formData = new FormData()
    formData.set('id', initial!.id)
    formData.set('name', trimmedName)
    formData.set('product_type', selectedProductType)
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
          onChange={(e) => setName(e.target.value)}
          placeholder="Ej: Black & White"
          className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm bg-white dark:bg-gray-900 dark:border-gray-700 dark:text-gray-100 dark:focus:ring-gray-400"
        />
      </div>

      <div>
        <label className="block text-sm font-medium mb-2">
          Tipo de producto <span className="text-red-600 dark:text-red-400">*</span>
        </label>
        <ChipMultiSelect
          options={PRODUCT_TYPE_OPTIONS}
          selectedIds={productTypeIds}
          onChange={handleProductTypeChange}
          singleSelect
        />
      </div>

      <div>
        <label className="block text-sm font-medium mb-2">Colecciones</label>
        {!selectedProductType ? (
          <p className="text-sm text-gray-400 dark:text-gray-500">
            Elige primero un tipo de producto para ver sus colecciones.
          </p>
        ) : visibleCategories.length === 0 ? (
          <p className="text-sm text-gray-400 dark:text-gray-500">No existen colecciones creadas aún.</p>
        ) : (
          <ChipMultiSelect
            options={visibleCategories.map((category) => ({ id: category.id, label: category.name }))}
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
