'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Upload, X } from 'lucide-react'
import type { Cap, Category, Gender, Tag } from '@/types/database'
import ChipMultiSelect from '@/components/ui/ChipMultiSelect'
import ImageLightbox from '@/components/ui/ImageLightbox'
import { createCapAction, updateCapAction } from '@/lib/actions/admin_caps_actions'
import { createClient } from '@/lib/supabase/client'
import { uploadCapImage } from '@/lib/storage/cap_images_client'
import { AppError } from '@/lib/errors/app_error'
import { useToast } from '@/contexts/ToastContext'
import { getVisibleTags } from '@/lib/utils/category_tag_filter'
import { APPAREL_COLOR_PALETTE } from '@/lib/constants/color_palette'
import { formatColorName } from '@/lib/utils/format_color_name'
import FormAlert from './FormAlert'

type CapFormProps =
  | {
      mode: 'create'
      genders: Gender[]
      categories: Category[]
      tags: Tag[]
      // tag_id -> category_id[] (ver getAllCategoryTagIds) — mismo criterio
      // que TshirtForm, reutilizado tal cual: category_tags es agnóstica de
      // tipo de producto.
      tagCategoryIds: Record<string, string[]>
      returnTo?: string
    }
  | {
      mode: 'edit'
      genders: Gender[]
      categories: Category[]
      tags: Tag[]
      tagCategoryIds: Record<string, string[]>
      cap: Cap
      returnTo?: string
      // CapImagesManager (ver app/admin/gorras/[id]/page.tsx): va antes de la
      // info básica, en la misma posición que la imagen principal en create.
      images?: React.ReactNode
    }

// Solo etiquetas que (a) pertenecen a alguna de las colecciones elegidas
// (getVisibleTags, agnóstico de tipo de producto — ver
// lib/utils/category_tag_filter.ts) Y (b) declaran product_type 'cap' o
// 'both' (ver 20260828000001_tags_product_type_and_active.sql): una
// colección 'both' puede tener etiquetas de camisetas asociadas por
// category_tags sin que eso las haga válidas para una gorra.
function visibleCapTags(tags: Tag[], tagCategoryIds: Record<string, string[]>, categoryIds: string[]): Tag[] {
  return getVisibleTags(tags, tagCategoryIds, categoryIds).filter(
    (tag) => tag.product_type === 'cap' || tag.product_type === 'both'
  )
}

export default function CapForm(props: CapFormProps) {
  const { mode, genders, categories, tags, tagCategoryIds, returnTo } = props
  const initial = props.mode === 'edit' ? props.cap : null
  const images = props.mode === 'edit' ? props.images : null
  const router = useRouter()
  const { showToast } = useToast()

  const [name, setName] = useState(initial?.name ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [price, setPrice] = useState(initial ? String(initial.price) : '')
  const [genderIds, setGenderIds] = useState<string[]>(initial ? [initial.gender_id] : [])
  const [categoryIds, setCategoryIds] = useState<string[]>(initial ? initial.categories.map((c) => c.id) : [])
  const [tagIds, setTagIds] = useState<string[]>(initial ? initial.tags.map((t) => t.id) : [])
  const [colorHex, setColorHex] = useState<string | null>(initial?.color_hex ?? null)
  const [colorName, setColorName] = useState(initial?.color ?? '')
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

  const visibleTags = useMemo(
    () => visibleCapTags(tags, tagCategoryIds, categoryIds),
    [tags, tagCategoryIds, categoryIds]
  )

  function handleCategoryChange(ids: string[]) {
    setCategoryIds(ids)
    const stillValid = new Set(visibleCapTags(tags, tagCategoryIds, ids).map((tag) => tag.id))
    setTagIds((prev) => prev.filter((id) => stillValid.has(id)))
  }

  function handlePickColor(swatch: { name: string; hex: string }) {
    setColorHex(swatch.hex)
    // Solo resincroniza el nombre cuando cambia el swatch elegido — igual
    // criterio que ColorPickerModal (no pisa un nombre ya editado a mano si
    // se reclickea el mismo color).
    if (swatch.hex !== colorHex) setColorName(swatch.name)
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

    const trimmedColorName = colorName.trim()
    if (!colorHex || !trimmedColorName) return setState({ error: 'Selecciona un color' })

    if (categoryIds.length === 0) return setState({ error: 'Selecciona una colección' })

    if (mode === 'create') {
      if (uploadingImage) return setState({ error: 'Espera a que termine de subirse la imagen' })
      if (!imageUrl) return setState({ error: 'La imagen principal es requerida' })

      const formData = new FormData()
      formData.set('name', trimmedName)
      formData.set('description', description.trim())
      formData.set('price', price)
      formData.set('gender_id', genderId)
      formData.set('color', trimmedColorName)
      formData.set('color_hex', colorHex)
      categoryIds.forEach((id) => formData.append('category_ids', id))
      tagIds.forEach((id) => formData.append('tag_ids', id))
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
    if (trimmedColorName !== initial!.color || colorHex !== initial!.color_hex) {
      formData.set('color', trimmedColorName)
      formData.set('color_hex', colorHex)
    }
    if (!sameIds(categoryIds, initial!.categories.map((c) => c.id))) {
      categoryIds.forEach((id) => formData.append('category_ids', id))
    }
    if (!sameIds(tagIds, initial!.tags.map((t) => t.id))) {
      formData.set('tag_ids_touched', '1')
      tagIds.forEach((id) => formData.append('tag_ids', id))
    }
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
        <label className="block text-sm font-medium mb-2">
          Color <span className="text-red-600 dark:text-red-400">*</span>
        </label>
        <div className="grid grid-cols-8 sm:grid-cols-11 gap-2 mb-3">
          {APPAREL_COLOR_PALETTE.map((swatch) => (
            <button
              key={swatch.hex}
              type="button"
              title={swatch.name}
              onClick={() => handlePickColor(swatch)}
              className={`w-8 h-8 rounded-full border-2 transition ${
                colorHex === swatch.hex ? 'border-black dark:border-gray-100 scale-110' : 'border-gray-200 dark:border-gray-700'
              }`}
              style={{ backgroundColor: swatch.hex }}
            />
          ))}
        </div>
        <input
          type="text"
          value={colorName}
          onChange={(e) => setColorName(e.target.value)}
          onBlur={() => setColorName((current) => (current.trim() ? formatColorName(current) : current))}
          placeholder="Nombre comercial, ej: Verde militar"
          className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm bg-white dark:bg-gray-900 dark:border-gray-700 dark:text-gray-100 dark:focus:ring-gray-400"
        />
      </div>

      <div>
        <label className="block text-sm font-medium mb-2">
          Colección <span className="text-red-600 dark:text-red-400">*</span>
        </label>
        {categories.length === 0 ? (
          <p className="text-sm text-gray-400 dark:text-gray-500">No existen colecciones creadas aún.</p>
        ) : (
          <ChipMultiSelect
            options={categories.map((category) => ({ id: category.id, label: category.name }))}
            selectedIds={categoryIds}
            onChange={handleCategoryChange}
            singleSelect
          />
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

// true si ambos arrays contienen exactamente los mismos ids (sin importar
// el orden) — mismo criterio que sameIds en TshirtForm.tsx.
function sameIds(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false
  const setB = new Set(b)
  return a.every((id) => setB.has(id))
}
