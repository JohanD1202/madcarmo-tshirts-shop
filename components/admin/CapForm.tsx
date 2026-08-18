'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { Cap, Category, Gender, Tag } from '@/types/database'
import ChipMultiSelect from '@/components/ui/ChipMultiSelect'
import { createCapAction, updateCapAction } from '@/lib/actions/admin_caps_actions'
import { uploadCapImage } from '@/lib/storage/cap_images_client'
import { useToast } from '@/contexts/ToastContext'
import { visibleTagsForProductType } from '@/lib/utils/product_type_filter'
import CapColorSwatchPicker from './CapColorSwatchPicker'
import ProductImageUploadField from './ProductImageUploadField'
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
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  const [uploadingMainImage, setUploadingMainImage] = useState(false)
  const [secondaryImageUrl, setSecondaryImageUrl] = useState<string | null>(null)
  const [uploadingSecondaryImage, setUploadingSecondaryImage] = useState(false)
  const uploadingImage = uploadingMainImage || uploadingSecondaryImage

  // Generado una sola vez: se usa como ruta en Storage (caps/{id}/...) y
  // luego como id definitivo de la fila al crear la gorra.
  const [capId] = useState(() => (mode === 'create' ? crypto.randomUUID() : ''))

  const [state, setState] = useState<{ error?: string; success?: string }>({})
  const [isPending, startTransition] = useTransition()

  const visibleTags = useMemo(
    () => visibleTagsForProductType(tags, tagCategoryIds, categoryIds, 'cap'),
    [tags, tagCategoryIds, categoryIds]
  )

  function handleCategoryChange(ids: string[]) {
    setCategoryIds(ids)
    const stillValid = new Set(visibleTagsForProductType(tags, tagCategoryIds, ids, 'cap').map((tag) => tag.id))
    setTagIds((prev) => prev.filter((id) => stillValid.has(id)))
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
      if (!secondaryImageUrl) return setState({ error: 'La imagen secundaria es requerida' })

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
      formData.set('secondary_image_url', secondaryImageUrl)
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
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-6">
            <ProductImageUploadField
              label="Imagen principal"
              productId={capId}
              uploadFn={uploadCapImage}
              onUploaded={setImageUrl}
              onUploadingChange={setUploadingMainImage}
              onError={(message) => setState({ error: message })}
            />
            <ProductImageUploadField
              label="Imagen secundaria"
              productId={capId}
              uploadFn={uploadCapImage}
              onUploaded={setSecondaryImageUrl}
              onUploadingChange={setUploadingSecondaryImage}
              onError={(message) => setState({ error: message })}
            />
          </div>
          <p className="text-xs text-gray-400 dark:text-gray-500">
            La imagen secundaria se muestra al pasar el cursor sobre la tarjeta del producto en la tienda. Podrás agregar más imágenes justo después de crearla.
          </p>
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
        <CapColorSwatchPicker
          color={colorName}
          colorHex={colorHex ?? ''}
          onChange={({ color, colorHex }) => {
            setColorName(color)
            setColorHex(colorHex)
          }}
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
