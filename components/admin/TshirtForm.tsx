'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Upload, X } from 'lucide-react'
import type { Category, Gender, Tshirt } from '@/types/database'
import { GENDER_OPTIONS } from '@/lib/constants/gender'
import { slugify } from '@/lib/utils/slugify'
import { createTshirtAction, updateTshirtAction } from '@/lib/actions/admin_tshirts_actions'
import { createClient } from '@/lib/supabase/client'
import { uploadTshirtImage } from '@/lib/storage/tshirt_images_client'
import { AppError } from '@/lib/errors/app_error'
import { useToast } from '@/contexts/ToastContext'
import FormAlert from './FormAlert'

type TshirtFormProps =
  | { mode: 'create'; categories: Category[] }
  | { mode: 'edit'; categories: Category[]; tshirt: Tshirt }

export default function TshirtForm(props: TshirtFormProps) {
  const { mode, categories } = props
  const initial = props.mode === 'edit' ? props.tshirt : null
  const router = useRouter()
  const { showToast } = useToast()

  const [name, setName] = useState(initial?.name ?? '')
  const [slug, setSlug] = useState(initial?.slug ?? '')
  const [slugTouched, setSlugTouched] = useState(false)
  const [description, setDescription] = useState(initial?.description ?? '')
  const [price, setPrice] = useState(initial ? String(initial.price) : '')
  const [categoryId, setCategoryId] = useState(initial?.category_id ?? '')
  const [gender, setGender] = useState<Gender>(initial?.gender ?? 'unisex')
  const [isVisible, setIsVisible] = useState(initial?.is_visible ?? true)
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  const [uploadingImage, setUploadingImage] = useState(false)

  // Generado una sola vez: se usa como ruta en Storage (tshirts/{id}/...) y
  // luego como id definitivo de la fila al crear la camiseta.
  const [tshirtId] = useState(() => (mode === 'create' ? crypto.randomUUID() : ''))

  const [state, setState] = useState<{ error?: string; success?: string }>({})
  const [isPending, startTransition] = useTransition()

  function handleNameChange(value: string) {
    setName(value)
    if (mode === 'create' && !slugTouched) setSlug(slugify(value))
  }

  async function handleImage(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return

    setState({})
    setImageUrl(null)
    setImagePreview(URL.createObjectURL(file))
    setUploadingImage(true)

    try {
      const supabase = createClient()
      const { url } = await uploadTshirtImage(supabase, tshirtId, file)
      setImageUrl(url)
    } catch (err) {
      setImagePreview(null)
      setState({ error: err instanceof AppError ? err.message : 'No se pudo subir la imagen' })
    } finally {
      setUploadingImage(false)
    }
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
      if (uploadingImage) return setState({ error: 'Espera a que termine de subirse la imagen' })
      if (!imageUrl) return setState({ error: 'La imagen principal es requerida' })

      const formData = new FormData()
      formData.set('name', trimmedName)
      formData.set('slug', slug.trim() || slugify(trimmedName))
      formData.set('description', description.trim())
      formData.set('price', price)
      formData.set('category_id', categoryId)
      formData.set('gender', gender)
      formData.set('tshirt_id', tshirtId)
      formData.set('image_url', imageUrl)

      startTransition(async () => {
        const result = await createTshirtAction({}, formData)
        if (result?.error) setState(result)
      })
      return
    }

    const formData = new FormData()
    formData.set('id', initial!.id)
    if (trimmedName !== initial!.name) formData.set('name', trimmedName)
    if (slug.trim() !== initial!.slug) formData.set('slug', slug.trim())
    if (description.trim() !== (initial!.description ?? '')) formData.set('description', description.trim())
    if (priceNumber !== initial!.price) formData.set('price', price)
    if ((categoryId || null) !== initial!.category_id) formData.set('category_id', categoryId)
    if (gender !== initial!.gender) formData.set('gender', gender)
    if (isVisible !== initial!.is_visible) formData.set('is_visible', String(isVisible))

    startTransition(async () => {
      const result = await updateTshirtAction({}, formData)
      setState(result)
      if (!result.error) {
        showToast(result.success ?? 'Cambios guardados')
        router.push('/admin/camisetas')
      }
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
          <label className={uploadingImage ? 'cursor-not-allowed' : 'cursor-pointer'}>
            {imagePreview ? (
              <div className="relative w-40 h-40">
                <img src={imagePreview} className="w-40 h-40 object-cover rounded-xl" alt="Vista previa" />
                {uploadingImage && (
                  <div className="absolute inset-0 bg-white/60 flex items-center justify-center text-xs rounded-xl">
                    Subiendo...
                  </div>
                )}
                <button
                  type="button"
                  disabled={uploadingImage}
                  onClick={(e) => { e.preventDefault(); setImagePreview(null); setImageUrl(null) }}
                  className="absolute -top-2 -right-2 bg-black text-white rounded-full p-1 disabled:opacity-50"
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
            <input
              type="file"
              accept="image/*"
              onChange={handleImage}
              disabled={uploadingImage}
              className="hidden"
            />
          </label>
          <p className="text-xs text-gray-400 mt-2">
            Podrás agregar más imágenes después de crear la camiseta.
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
        <div>
          <label className="block text-sm font-medium mb-2">Nombre</label>
          <input
            type="text"
            value={name}
            onChange={(e) => handleNameChange(e.target.value)}
            placeholder="Ej: Camiseta The Warning"
            className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm"
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-2">Slug (URL)</label>
          <input
            type="text"
            value={slug}
            onChange={(e) => { setSlugTouched(true); setSlug(e.target.value) }}
            placeholder="camiseta-the-warning"
            className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm"
          />
        </div>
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

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 items-end">
        <div>
          <label className="block text-sm font-medium mb-2">Género</label>
          <select
            value={gender}
            onChange={(e) => setGender(e.target.value as Gender)}
            className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm bg-white"
          >
            {GENDER_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </div>

        {mode === 'edit' && (
          <label className="flex items-center gap-2 text-sm pb-3">
            <input
              type="checkbox"
              checked={isVisible}
              onChange={(e) => setIsVisible(e.target.checked)}
              className="rounded"
            />
            Visible en la tienda
          </label>
        )}
      </div>

      <button
        type="submit"
        disabled={isPending || uploadingImage}
        className="w-full bg-black text-white py-3 rounded-lg hover:bg-gray-800 transition disabled:opacity-50 text-sm font-medium"
      >
        {uploadingImage
          ? 'Subiendo imagen...'
          : isPending
            ? 'Guardando...'
            : mode === 'create'
              ? 'Crear camiseta'
              : 'Guardar cambios'}
      </button>
    </form>
  )
}
