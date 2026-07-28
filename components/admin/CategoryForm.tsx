'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { Category } from '@/types/database'
import { createCategoryAction, updateCategoryAction } from '@/lib/actions/admin_categories_actions'
import FormAlert from './FormAlert'

type CategoryFormProps =
  | { mode: 'create'; onDone: () => void }
  | { mode: 'edit'; category: Category; onDone: () => void }

export default function CategoryForm(props: CategoryFormProps) {
  const { mode, onDone } = props
  const initial = mode === 'edit' ? props.category : null
  const router = useRouter()

  const [name, setName] = useState(initial?.name ?? '')
  const [displayOrder, setDisplayOrder] = useState(String(initial?.display_order ?? 0))

  const [state, setState] = useState<{ error?: string; success?: string }>({})
  const [isPending, startTransition] = useTransition()

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setState({})

    const trimmedName = name.trim()
    if (!trimmedName) return setState({ error: 'El nombre es requerido' })

    const order = Number(displayOrder)
    if (displayOrder !== '' && Number.isNaN(order)) {
      return setState({ error: 'El orden debe ser un número' })
    }

    const formData = new FormData()
    formData.set('name', trimmedName)
    formData.set('display_order', displayOrder || '0')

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
    <form onSubmit={handleSubmit} className="bg-white rounded-2xl border p-6 flex flex-col gap-5">
      <FormAlert error={state.error} success={state.success} />

      <div>
        <label className="block text-sm font-medium mb-2">Nombre</label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ej: Rock"
          className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm"
        />
      </div>

      <div className="max-w-[160px]">
        <label className="block text-sm font-medium mb-2">Orden de aparición</label>
        <input
          type="number"
          value={displayOrder}
          onChange={(e) => setDisplayOrder(e.target.value)}
          className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm"
        />
      </div>

      <div className="flex gap-3">
        <button
          type="submit"
          disabled={isPending}
          className="bg-black text-white px-5 py-3 rounded-lg hover:bg-gray-800 transition disabled:opacity-50 text-sm font-medium"
        >
          {isPending ? 'Guardando...' : mode === 'create' ? 'Crear categoría' : 'Guardar cambios'}
        </button>
        <button
          type="button"
          onClick={onDone}
          disabled={isPending}
          className="border px-5 py-3 rounded-lg hover:bg-gray-50 transition text-sm disabled:opacity-50"
        >
          Cancelar
        </button>
      </div>
    </form>
  )
}
