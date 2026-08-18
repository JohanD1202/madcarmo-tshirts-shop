'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { Category, ProductType } from '@/types/database'
import { createCategoryAction, updateCategoryAction } from '@/lib/actions/admin_categories_actions'
import ChipMultiSelect from '@/components/ui/ChipMultiSelect'
import FormAlert from './FormAlert'

const PRODUCT_TYPE_OPTIONS: { id: ProductType; label: string }[] = [
  { id: 'tshirt', label: 'Camisetas' },
  { id: 'cap', label: 'Gorras' },
  { id: 'combo', label: 'Combos' },
]

type CategoryFormProps =
  | { mode: 'create'; onDone: () => void }
  | { mode: 'edit'; category: Category; onDone: () => void }

export default function CategoryForm(props: CategoryFormProps) {
  const { mode, onDone } = props
  const initial = mode === 'edit' ? props.category : null
  const router = useRouter()

  const [name, setName] = useState(initial?.name ?? '')
  // Selección múltiple real (ver 20260831010000_category_tag_product_types_multi.sql):
  // ya no hay "Ambas" — "camisetas y gorras" se elige marcando ambos chips.
  const [productTypeIds, setProductTypeIds] = useState<string[]>(initial?.product_types ?? [])

  const [state, setState] = useState<{ error?: string; success?: string }>({})
  const [isPending, startTransition] = useTransition()

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setState({})

    const trimmedName = name.trim()
    if (!trimmedName) return setState({ error: 'El nombre es requerido' })

    if (productTypeIds.length === 0) return setState({ error: 'Selecciona al menos un tipo de producto' })

    const formData = new FormData()
    formData.set('name', trimmedName)
    productTypeIds.forEach((id) => formData.append('product_types', id))

    if (mode === 'create') {
      startTransition(async () => {
        const result = await createCategoryAction({}, formData)
        setState(result)
        if (!result.error) {
          router.refresh()
          onDone()
        }
      })
      return
    }

    formData.set('id', initial!.id)

    startTransition(async () => {
      const result = await updateCategoryAction({}, formData)
      setState(result)
      if (!result.error) {
        router.refresh()
        onDone()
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
          placeholder="Ej: Rock"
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
          onChange={setProductTypeIds}
        />
      </div>

      <div className="flex gap-3">
        <button
          type="submit"
          disabled={isPending}
          className="bg-black text-white px-5 py-3 rounded-lg hover:bg-gray-800 transition disabled:opacity-50 text-sm font-medium"
        >
          {isPending ? 'Guardando...' : mode === 'create' ? 'Crear colección' : 'Guardar cambios'}
        </button>
        <button
          type="button"
          onClick={onDone}
          disabled={isPending}
          className="border dark:border-gray-700 px-5 py-3 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 transition text-sm disabled:opacity-50"
        >
          Cancelar
        </button>
      </div>
    </form>
  )
}
