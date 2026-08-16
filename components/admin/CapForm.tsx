'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Upload, X } from 'lucide-react'
import type { Cap, Gender } from '@/types/database'
import ChipMultiSelect from '@/components/ui/ChipMultiSelect'
import ImageLightbox from '@/components/ui/ImageLightbox'
import { createCapAction, updateCapAction } from '@/lib/actions/admin_caps_actions'
import { createClient } from '@/lib/supabase/client'
import { uploadCapImage } from '@/lib/storage/cap_images_client'
import { AppError } from '@/lib/errors/app_error'
import { useToast } from '@/contexts/ToastContext'
import FormAlert from './FormAlert'

type CapFormProps =
  | {
      mode: 'create'
      genders: Gender[]
      returnTo?: string
    }
  | {
      mode: 'edit'
      genders: Gender[]
      cap: Cap
      returnTo?: string
      // CapImagesManager (ver app/admin/gorras/[id]/page.tsx): va antes de la
      // info básica, en la misma posición que la imagen principal en create.
      images?: React.ReactNode
    }

// Mismo formulario que TshirtForm (ver ese componente), reducido a los
// campos que Gorras realmente tiene: sin categorías/etiquetas/variantes de
// color+talla (la única variante, talla 'U', la crea createCap
// automáticamente — ver lib/services/caps_service.ts — nunca se gestiona
// desde acá) y género como selección única (ChipMultiSelect singleSelect),
// no múltiple como camisetas.
export default function CapForm(props: CapFormProps) {
  const { mode, genders, returnTo } = props
  const initial = props.mode === 'edit' ? props.cap : null
  const images = props.mode === 'edit' ? props.images : null
  const router = useRouter()
  const { showToast } = useToast()

  const [name, setName] = useState(initial?.name ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [price, setPrice] = useState(initial ? String(initial.price) : '')
  const [genderIds, setGenderIds] = useState<string[]>(initial ? [initial.gender_id] : [])
  const [isVisible, setIsVisible] = useState(initial?.is_visible ?? true)
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  const [uploadingImage, setUploadingImage] = useState(false)
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null)

  // Generado una sola vez: se usa como ruta en Storage (caps/{id}/...) y
  // luego como id definitivo de la fila al crear la gorra.
  const [capId] = useState(() => (mode === 'create' ? crypto.randomUUID() : ''))

  const [state, setState] = useState<{ error?: string; success?: string }>({})
  const [isPending, startTransition] = useTransition()

  async function handleImage(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return

    setState({})
    setImageUrl(null)
    setImagePreview(URL.createObjectURL(file))
    setUploadingImage(true)

    try {
      const supabase = createClient()
      const { url } = await uploadCapImage(supabase, capId, file)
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

    if (genderIds.length === 0) return setState({ error: 'Selecciona un género' })
    const genderId = genderIds[0]

    if (mode === 'create') {
      if (uploadingImage) return setState({ error: 'Espera a que termine de subirse la imagen' })
      if (!imageUrl) return setState({ error: 'La imagen principal es requerida' })

      const formData = new FormData()
      formData.set('name', trimmedName)
      formData.set('description', description.trim())
      formData.set('price', price)
      formData.set('gender_id', genderId)
      formData.set('cap_id', capId)
      formData.set('image_url', imageUrl)
      if (returnTo) formData.set('from', returnTo)

      startTransition(async () => {
        const result = await createCapAction({}, formData)
        if (result?.error) setState(result)
      })
      return
    }

    const formData = new FormData()
    formData.set('id', initial!.id)
    if (trimmedName !== initial!.name) formData.set('name', trimmedName)
    if (description.trim() !== (initial!.description ?? '')) formData.set('description', description.trim())
    if (priceNumber !== initial!.price) formData.set('price', price)
    if (genderId !== initial!.gender_id) formData.set('gender_id', genderId)
    if (isVisible !== initial!.is_visible) formData.set('is_visible', String(isVisible))

    startTransition(async () => {
      const result = await updateCapAction({}, formData)
      if (result.error) {
        setState(result)
        return
      }

      setState(result)
      showToast(result.success ?? 'Cambios guardados')
      router.push(returnTo || '/admin/gorras')
    })
  }

  return (
    <form onSubmit={handleSubmit} className={mode === 'edit' ? 'flex flex-col gap-8' : 'bg-white dark:bg-gray-900 dark:border-gray-800 rounded-2xl border p-6 flex flex-col gap-6'}>
    {images}

    <div className={mode === 'edit' ? 'bg-white dark:bg-gray-900 dark:border-gray-800 rounded-2xl border p-6 flex flex-col gap-6' : 'contents'}>
      <FormAlert error={state.error} success={state.success} />

      {mode === 'create' && (
        <div>
          <label className="block text-sm font-medium mb-2">
            Imagen principal <span className="text-red-600 dark:text-red-400">*</span>
          </label>
          {imagePreview ? (
            <div className="relative w-40 h-40">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imagePreview}
                onClick={() => setLightboxSrc(imagePreview)}
                className="w-40 h-40 object-cover rounded-xl cursor-pointer"
                alt="Vista previa"
              />
              {uploadingImage && (
                <div className="absolute inset-0 bg-white/60 dark:bg-gray-900/60 flex items-center justify-center text-xs text-black dark:text-gray-100 rounded-xl">
                  Subiendo...
                </div>
              )}
              <button
                type="button"
                disabled={uploadingImage}
                onClick={() => { setImagePreview(null); setImageUrl(null) }}
                className="absolute -top-2 -right-2 bg-black text-white rounded-full p-1 disabled:opacity-50"
              >
                <X size={12} />
              </button>
            </div>
          ) : (
            <label className="cursor-pointer">
              <div className="w-40 h-40 border-2 border-dashed border-gray-300 dark:border-gray-700 rounded-xl flex flex-col items-center justify-center gap-2 text-gray-400 dark:text-gray-500 hover:border-black dark:hover:border-gray-400 hover:text-black dark:hover:text-gray-200 transition">
                <Upload size={24} />
                <span className="text-xs">Subir imagen</span>
              </div>
              <input type="file" accept="image/*" onChange={handleImage} className="hidden" />
            </label>
          )}
          <p className="text-xs text-gray-400 dark:text-gray-500 mt-2">
            Podrás agregar más imágenes justo después de crearla.
          </p>
          <ImageLightbox src={lightboxSrc} onClose={() => setLightboxSrc(null)} />
        </div>
      )}

      <div>
        <label className="block text-sm font-medium mb-2">Nombre</label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ej: Gorra Bad Bunny - Un verano sin ti"
          className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm bg-white dark:bg-gray-900 dark:border-gray-700 dark:text-gray-100 dark:focus:ring-gray-400"
        />
      </div>

      <div>
        <label className="block text-sm font-medium mb-2">Descripción</label>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Descripción de la gorra..."
          rows={3}
          className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm resize-none bg-white dark:bg-gray-900 dark:border-gray-700 dark:text-gray-100 dark:focus:ring-gray-400"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 items-end">
        <div>
          <label className="block text-sm font-medium mb-2">
            Género <span className="text-red-600 dark:text-red-400">*</span>
          </label>
          <ChipMultiSelect
            options={genders.map((gender) => ({ id: gender.id, label: gender.name }))}
            selectedIds={genderIds}
            onChange={setGenderIds}
            singleSelect
          />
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

      <div>
        <label className="block text-sm font-medium mb-2">Precio (COP)</label>
        <input
          type="number"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          onWheel={(e) => e.currentTarget.blur()}
          placeholder="Ej: 79900"
          className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm bg-white dark:bg-gray-900 dark:border-gray-700 dark:text-gray-100 dark:focus:ring-gray-400 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
        />
      </div>

      <button
        type="submit"
        disabled={isPending || uploadingImage}
        className="w-full bg-black text-white py-3 rounded-lg hover:bg-gray-800 transition disabled:opacity-50 text-sm font-medium"
      >
        {uploadingImage ? 'Subiendo imagen...' : isPending ? 'Guardando...' : mode === 'create' ? 'Crear gorra' : 'Guardar cambios'}
      </button>
    </div>
    </form>
  )
}
