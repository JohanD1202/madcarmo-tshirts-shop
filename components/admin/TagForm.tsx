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
  { id: 'combo', label: 'Combos' },
]

type TagFormProps =
  | { mode: 'create'; categories: Category[] }
  | { mode: 'edit'; tag: Tag; categories: Category[]; initialCategoryIds: string[] }

// Colecciones compatibles con el conjunto de tipos de producto elegido para
// la etiqueta: unión, no intersección — una colección aparece si aplica a
// AL MENOS UNO de los tipos seleccionados (ej. Camisetas + Gorras muestra
// las colecciones de camisetas y las de gorras juntas, ver
// 20260831010000_category_tag_product_types_multi.sql).
function categoriesForProductTypes(categories: Category[], productTypes: ProductType[]): Category[] {
  if (productTypes.length === 0) return []
  return categories.filter((category) => category.product_types.some((pt) => productTypes.includes(pt)))
}

export default function TagForm(props: TagFormProps) {
  const { mode, categories } = props
  const initial = mode === 'edit' ? props.tag : null
  const router = useRouter()

  const [name, setName] = useState(initial?.name ?? '')
  // Selección múltiple real (ya no hay "Ambas") — ver PRODUCT_TYPE_OPTIONS.
  const [productTypeIds, setProductTypeIds] = useState<string[]>(initial?.product_types ?? [])
  const [categoryIds, setCategoryIds] = useState<string[]>(
    mode === 'edit' ? props.initialCategoryIds : []
  )

  const [state, setState] = useState<{ error?: string; success?: string }>({})
  const [isPending, startTransition] = useTransition()

  const selectedProductTypes = productTypeIds as ProductType[]
  const visibleCategories = useMemo(
    () => categoriesForProductTypes(categories, selectedProductTypes),
    [categories, selectedProductTypes]
  )

  function handleProductTypeChange(ids: string[]) {
    setProductTypeIds(ids)
    // Cambiar los tipos de producto puede dejar seleccionada una colección
    // que ya no aplica a ninguno de ellos (ej. una colección solo de Gorras
    // tras pasar a solo Camisetas) — se descarta para no enviar una
    // asociación sin sentido.
    const nextProductTypes = ids as ProductType[]
    const stillVisible = new Set(categoriesForProductTypes(categories, nextProductTypes).map((c) => c.id))
    setCategoryIds((prev) => prev.filter((id) => stillVisible.has(id)))
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setState({})

    const trimmedName = name.trim()
    if (!trimmedName) return setState({ error: 'El nombre es requerido' })

    if (selectedProductTypes.length === 0) return setState({ error: 'Selecciona al menos un tipo de producto' })

    if (categoryIds.length === 0) return setState({ error: 'Selecciona al menos una colección' })

    if (mode === 'create') {
      const formData = new FormData()
      formData.set('name', trimmedName)
      selectedProductTypes.forEach((pt) => formData.append('product_types', pt))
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
    selectedProductTypes.forEach((pt) => formData.append('product_types', pt))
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
        />
      </div>

      <div>
        <label className="block text-sm font-medium mb-2">Colecciones</label>
        {selectedProductTypes.length === 0 ? (
          <p className="text-sm text-gray-400 dark:text-gray-500">
            Elige primero al menos un tipo de producto para ver sus colecciones.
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
