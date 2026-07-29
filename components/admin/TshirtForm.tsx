'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Upload, X } from 'lucide-react'
import type { Category, Gender, Tag, Tshirt } from '@/types/database'
import ChipMultiSelect from '@/components/ui/ChipMultiSelect'
import ImageLightbox from '@/components/ui/ImageLightbox'
import { createTshirtAction, updateTshirtAction } from '@/lib/actions/admin_tshirts_actions'
import { createClient } from '@/lib/supabase/client'
import { uploadTshirtImage } from '@/lib/storage/tshirt_images_client'
import { AppError } from '@/lib/errors/app_error'
import { useToast } from '@/contexts/ToastContext'
import FormAlert from './FormAlert'

type TshirtFormProps =
  | {
      mode: 'create'
      categories: Category[]
      genders: Gender[]
      tags: Tag[]
      // tag_id -> category_id[] (ver category_tags / getAllCategoryTagIds) —
      // acota qué etiquetas se pueden mostrar/elegir según las categorías
      // seleccionadas, mismo criterio que CategoryFilterBar en la tienda.
      tagCategoryIds: Record<string, string[]>
      returnTo?: string
      children?: never
    }
  | {
      mode: 'edit'
      categories: Category[]
      genders: Gender[]
      tags: Tag[]
      tagCategoryIds: Record<string, string[]>
      tshirt: Tshirt
      returnTo?: string
      // TshirtImagesManager (ver app/admin/camisetas/[id]/page.tsx): va antes
      // de la info básica, en la misma posición que la imagen principal en
      // create.
      images?: React.ReactNode
      // TshirtVariantsManager/TshirtPromotionsPanel: van después de la info
      // básica y antes del botón, mismo orden que create tendría si ya
      // existiera la fila.
      children?: React.ReactNode
    }

// true si ambos arrays contienen exactamente los mismos ids (sin importar
// el orden) — usado para decidir si category_ids/gender_ids cambiaron en
// modo edición, ya no alcanza con !== porque ahora son arrays.
function sameIds(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false
  const setB = new Set(b)
  return a.every((id) => setB.has(id))
}

// Solo la info básica de la camiseta + imagen principal — el resto
// (imágenes adicionales, variantes, promociones) se gestiona en
// /admin/camisetas/{id} vía TshirtImagesManager/TshirtVariantsManager/
// TshirtPromotionsPanel, los mismos componentes en creación y edición: una
// vez creada la fila básica, createTshirtAction redirige ahí (ver
// lib/actions/admin_tshirts_actions.ts).
export default function TshirtForm(props: TshirtFormProps) {
  const { mode, categories, genders, tags, tagCategoryIds, returnTo } = props
  const initial = props.mode === 'edit' ? props.tshirt : null
  const images = props.mode === 'edit' ? props.images : null
  const children = props.mode === 'edit' ? props.children : null
  const router = useRouter()
  const { showToast } = useToast()

  const [name, setName] = useState(initial?.name ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [price, setPrice] = useState(initial ? String(initial.price) : '')
  const [categoryIds, setCategoryIds] = useState<string[]>(initial ? initial.categories.map((c) => c.id) : [])
  const [genderIds, setGenderIds] = useState<string[]>(initial ? initial.genders.map((g) => g.id) : [])
  const [tagIds, setTagIds] = useState<string[]>(initial ? initial.tags.map((t) => t.id) : [])
  const [isVisible, setIsVisible] = useState(initial?.is_visible ?? true)
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  const [uploadingImage, setUploadingImage] = useState(false)
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null)

  // Generado una sola vez: se usa como ruta en Storage (tshirts/{id}/...) y
  // luego como id definitivo de la fila al crear la camiseta.
  const [tshirtId] = useState(() => (mode === 'create' ? crypto.randomUUID() : ''))

  const [state, setState] = useState<{ error?: string; success?: string }>({})
  const [isPending, startTransition] = useTransition()

  // Sin categoría seleccionada: ninguna etiqueta (evita combinaciones sin
  // sentido). Con una o más: solo las que pertenecen (vía category_tags) a
  // alguna de las categorías seleccionadas — misma unión que ya usa
  // CategoryFilterBar en la tienda.
  const visibleTags =
    categoryIds.length === 0
      ? []
      : tags.filter((tag) => (tagCategoryIds[tag.id] ?? []).some((categoryId) => categoryIds.includes(categoryId)))

  // Al cambiar las categorías, cualquier etiqueta ya elegida que deje de
  // pertenecer al nuevo conjunto se desmarca automáticamente.
  function handleCategoryIdsChange(newCategoryIds: string[]) {
    setCategoryIds(newCategoryIds)

    const stillValid =
      newCategoryIds.length === 0
        ? new Set<string>()
        : new Set(
            tags
              .filter((tag) => (tagCategoryIds[tag.id] ?? []).some((categoryId) => newCategoryIds.includes(categoryId)))
              .map((tag) => tag.id)
          )

    setTagIds((prev) => prev.filter((id) => stillValid.has(id)))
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

    if (categoryIds.length === 0) return setState({ error: 'Selecciona una categoría' })
    if (genderIds.length === 0) return setState({ error: 'Selecciona al menos un género' })

    if (mode === 'create') {
      if (uploadingImage) return setState({ error: 'Espera a que termine de subirse la imagen' })
      if (!imageUrl) return setState({ error: 'La imagen principal es requerida' })

      const formData = new FormData()
      formData.set('name', trimmedName)
      formData.set('description', description.trim())
      formData.set('price', price)
      categoryIds.forEach((id) => formData.append('category_ids', id))
      genderIds.forEach((id) => formData.append('gender_ids', id))
      tagIds.forEach((id) => formData.append('tag_ids', id))
      formData.set('tshirt_id', tshirtId)
      formData.set('image_url', imageUrl)
      if (returnTo) formData.set('from', returnTo)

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
    if (!sameIds(categoryIds, initial!.categories.map((c) => c.id))) {
      categoryIds.forEach((id) => formData.append('category_ids', id))
    }
    if (!sameIds(genderIds, initial!.genders.map((g) => g.id))) {
      genderIds.forEach((id) => formData.append('gender_ids', id))
    }
    // tag_ids, a diferencia de category_ids/gender_ids, puede pasar a estar
    // vacío legítimamente (quitar todas las etiquetas) — si solo dependiera
    // de "¿se appendeó algún id?", vaciar todo sería indistinguible de "sin
    // cambios" del lado del servidor. Se agrega un sentinel explícito.
    if (!sameIds(tagIds, initial!.tags.map((t) => t.id))) {
      tagIds.forEach((id) => formData.append('tag_ids', id))
      formData.set('tag_ids_touched', '1')
    }
    if (isVisible !== initial!.is_visible) formData.set('is_visible', String(isVisible))

    startTransition(async () => {
      const result = await updateTshirtAction({}, formData)
      setState(result)
      if (!result.error) {
        showToast(result.success ?? 'Cambios guardados')
        router.push(returnTo || '/admin/camisetas')
      }
    })
  }

  return (
    <form onSubmit={handleSubmit} className={mode === 'edit' ? 'flex flex-col gap-8' : 'bg-white rounded-2xl border p-6 flex flex-col gap-6'}>
    {images}

    <div className={mode === 'edit' ? 'bg-white rounded-2xl border p-6 flex flex-col gap-6' : 'contents'}>
      <FormAlert error={state.error} success={state.success} />

      {mode === 'create' && (
        <div>
          <label className="block text-sm font-medium mb-2">
            Imagen principal <span className="text-red-600">*</span>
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
                <div className="absolute inset-0 bg-white/60 flex items-center justify-center text-xs rounded-xl">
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
              <div className="w-40 h-40 border-2 border-dashed border-gray-300 rounded-xl flex flex-col items-center justify-center gap-2 text-gray-400 hover:border-black hover:text-black transition">
                <Upload size={24} />
                <span className="text-xs">Subir imagen</span>
              </div>
              <input type="file" accept="image/*" onChange={handleImage} className="hidden" />
            </label>
          )}
          <p className="text-xs text-gray-400 mt-2">
            Podrás agregar más imágenes, ajustar variantes y aplicar promociones justo después de crearla.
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
          placeholder="Ej: Camiseta Bad Bunny - Un verano sin ti"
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
            onWheel={(e) => e.currentTarget.blur()}
            placeholder="Ej: 79900"
            className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-2">
            Categoría <span className="text-red-600">*</span>
          </label>
          <ChipMultiSelect
            options={categories.map((category) => ({ id: category.id, label: category.name }))}
            selectedIds={categoryIds}
            onChange={handleCategoryIdsChange}
            singleSelect
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 items-end">
        <div>
          <label className="block text-sm font-medium mb-2">
            Géneros <span className="text-red-600">*</span>
          </label>
          <ChipMultiSelect
            options={genders.map((gender) => ({ id: gender.id, label: gender.name }))}
            selectedIds={genderIds}
            onChange={setGenderIds}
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

      {visibleTags.length > 0 && (
        <div>
          <label className="block text-sm font-medium mb-2">Etiquetas</label>
          <ChipMultiSelect
            options={visibleTags.map((tag) => ({ id: tag.id, label: tag.name }))}
            selectedIds={tagIds}
            onChange={setTagIds}
          />
        </div>
      )}

      {mode === 'create' && (
        <button
          type="submit"
          disabled={isPending || uploadingImage}
          className="w-full bg-black text-white py-3 rounded-lg hover:bg-gray-800 transition disabled:opacity-50 text-sm font-medium"
        >
          {uploadingImage ? 'Subiendo imagen...' : isPending ? 'Guardando...' : 'Crear camiseta'}
        </button>
      )}
    </div>

    {children}

    {mode === 'edit' && (
      <button
        type="submit"
        disabled={isPending}
        className="w-full bg-black text-white py-3 rounded-lg hover:bg-gray-800 transition disabled:opacity-50 text-sm font-medium"
      >
        {isPending ? 'Guardando...' : 'Guardar cambios'}
      </button>
    )}
    </form>
  )
}
