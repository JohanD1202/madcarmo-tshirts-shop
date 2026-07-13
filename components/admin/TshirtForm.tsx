'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Upload, X } from 'lucide-react'
import type { Category, Tshirt } from '@/types/database'
import { createTshirtAction, updateTshirtAction } from '@/lib/actions/admin_tshirts_actions'
import FormAlert from './FormAlert'

type TshirtFormProps =
  | { mode: 'create'; categories: Category[] }
  | { mode: 'edit'; categories: Category[]; tshirt: Tshirt }

export default function TshirtForm(props: TshirtFormProps) {
  const { mode, categories } = props
  const initial = props.mode === 'edit' ? props.tshirt : null
  const router = useRouter()

  const [name, setName] = useState(initial?.name ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [price, setPrice] = useState(initial ? String(initial.price) : '')
  const [categoryId, setCategoryId] = useState(initial?.category_id ?? '')
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [imagePreview, setImagePreview] = useState<string | null>(null)

  const [state, setState] = useState<{ error?: string; success?: string }>({})
  const [isPending, startTransition] = useTransition()

  function handleImage(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setImageFile(file)
    setImagePreview(URL.createObjectURL(file))
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setState({})

    const trimmedName = name.trim()
    if (!trimmedName) return setState({ error: 'El nombre es requerido' })

    const priceNumber = Number(price)
    if (!price || Number.isNaN(priceNumber) || priceNumber <= 0) {
      return setState({ error: 'El precio debe ser un número mayor a 0' })
    }

    if (!categoryId) return setState({ error: 'La categoría es requerida' })

    if (mode === 'create') {
      if (!imageFile) return setState({ error: 'La imagen principal es requerida' })

      const formData = new FormData()
      formData.set('name', trimmedName)
      formData.set('description', description.trim())
      formData.set('price', price)
      formData.set('category_id', categoryId)
      formData.set('image', imageFile)

      startTransition(async () => {
        const result = await createTshirtAction({}, formData)
        if (result?.error) setState(result)
      })
      return
    }

    const formData = new FormData()
    formData.set('id', initial!.id)
    if (trimmedName !== initial!.name) formData.set('name', trimmedName)
    if (description.trim() !== (initial!.description ?? '')) formData.set('description', description.trim())
    if (priceNumber !== initial!.price) formData.set('price', price)
    if ((categoryId || null) !== initial!.category_id) formData.set('category_id', categoryId)

    startTransition(async () => {
      const result = await updateTshirtAction({}, formData)
      setState(result)
      if (!result.error) router.refresh()
    })
  }

  return (
    <form onSubmit={handleSubmit} className="bg-white rounded-2xl border p-6 flex flex-col gap-6">
      <FormAlert error={state.error} success={state.success} />

      {mode === 'create' && (
        <div>
          <label className="block text-sm font-medium mb-2">
            Imagen principal <span className="text-red-600">*</span>
          </label>
          <label className="cursor-pointer">
            {imagePreview ? (
              <div className="relative w-40 h-40">
                <img src={imagePreview} className="w-40 h-40 object-cover rounded-xl" alt="Vista previa" />
                <button
                  type="button"
                  onClick={(e) => { e.preventDefault(); setImageFile(null); setImagePreview(null) }}
                  className="absolute -top-2 -right-2 bg-black text-white rounded-full p-1"
                >
                  <X size={12} />
                </button>
              </div>
            ) : (
              <div className="w-40 h-40 border-2 border-dashed border-gray-300 rounded-xl flex flex-col items-center justify-center gap-2 text-gray-400 hover:border-black hover:text-black transition">
                <Upload size={24} />
                <span className="text-xs">Subir imagen</span>
              </div>
            )}
            <input type="file" accept="image/*" onChange={handleImage} className="hidden" />
          </label>
          <p className="text-xs text-gray-400 mt-2">
            Podrás agregar más imágenes después de crear la camiseta.
          </p>
        </div>
      )}

      <div>
        <label className="block text-sm font-medium mb-2">Nombre</label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ej: Camiseta Negra The Warning"
          className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm"
        />
      </div>

      <div>
        <label className="block text-sm font-medium mb-2">Descripción</label>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Descripción de la camiseta..."
          rows={3}
          className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm resize-none"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
        <div>
          <label className="block text-sm font-medium mb-2">Precio (COP)</label>
          <input
            type="number"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="Ej: 79900"
            className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm"
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-2">
            Categoría <span className="text-red-600">*</span>
          </label>
          <select
            required
            value={categoryId ?? ''}
            onChange={(e) => setCategoryId(e.target.value)}
            className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm bg-white"
          >
            <option value="" disabled>Selecciona una categoría...</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <button
        type="submit"
        disabled={isPending}
        className="w-full bg-black text-white py-3 rounded-lg hover:bg-gray-800 transition disabled:opacity-50 text-sm font-medium"
      >
        {isPending
          ? 'Guardando...'
          : mode === 'create'
            ? 'Crear camiseta'
            : 'Guardar cambios'}
      </button>
    </form>
  )
}
