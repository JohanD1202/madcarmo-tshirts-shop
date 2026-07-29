'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Upload, X, Plus } from 'lucide-react'
import type { Category, Gender, Tag, Tshirt, Promotion } from '@/types/database'
import { SIZE_ORDER } from '@/lib/constants/size_order'
import { KNOWN_COLORS, getColorValue } from '@/lib/constants/color_map'
import ChipMultiSelect from '@/components/ui/ChipMultiSelect'
import ImageLightbox from '@/components/ui/ImageLightbox'
import { createTshirtAction, updateTshirtAction } from '@/lib/actions/admin_tshirts_actions'
import { createClient } from '@/lib/supabase/client'
import { uploadTshirtImage } from '@/lib/storage/tshirt_images_client'
import { AppError } from '@/lib/errors/app_error'
import { useToast } from '@/contexts/ToastContext'
import ColorPickerModal from './ColorPickerModal'
import FormAlert from './FormAlert'

type TshirtFormProps =
  | { mode: 'create'; categories: Category[]; genders: Gender[]; tags: Tag[]; promotions?: Promotion[]; returnTo?: string }
  | { mode: 'edit'; categories: Category[]; genders: Gender[]; tags: Tag[]; tshirt: Tshirt; returnTo?: string }

type PendingImage = {
  tempId: string
  url: string | null
  preview: string
  uploading: boolean
}

// Una fila por color en la grilla de variantes: `enabled` es el checkbox
// maestro del color, `sizes` las tallas marcadas para ese color. Todas las
// combinaciones del catálogo de colores por defecto (KNOWN_COLORS ×
// SIZE_ORDER) empiezan marcadas — el admin desmarca lo que no existe, en vez
// de tener que pedir cada variante una por una.
type ColorVariantRow = {
  name: string
  hex: string
  enabled: boolean
  sizes: Record<string, boolean>
}

function fullSizeSet(checkedSize?: string): Record<string, boolean> {
  return Object.fromEntries(SIZE_ORDER.map((s) => [s, checkedSize ? s === checkedSize : true]))
}

function defaultColorRows(): ColorVariantRow[] {
  return KNOWN_COLORS.map((name) => ({
    name: name[0].toUpperCase() + name.slice(1),
    hex: getColorValue(name),
    enabled: true,
    sizes: fullSizeSet(),
  }))
}

// true si ambos arrays contienen exactamente los mismos ids (sin importar
// el orden) — usado para decidir si category_ids/gender_ids cambiaron en
// modo edición, ya no alcanza con !== porque ahora son arrays.
function sameIds(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false
  const setB = new Set(b)
  return a.every((id) => setB.has(id))
}

export default function TshirtForm(props: TshirtFormProps) {
  const { mode, categories, genders, tags, returnTo } = props
  const initial = props.mode === 'edit' ? props.tshirt : null
  const promotions = props.mode === 'create' ? props.promotions ?? [] : []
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

  // Imágenes adicionales, variantes y promociones: opcionales, solo en modo
  // create — se resuelven en la misma createTshirtAction (ver
  // lib/actions/admin_tshirts_actions.ts) en vez de requerir la pantalla de
  // edición aparte.
  const [extraImages, setExtraImages] = useState<PendingImage[]>([])
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null)
  const [colorRows, setColorRows] = useState<ColorVariantRow[]>(() => (mode === 'create' ? defaultColorRows() : []))
  const [colorPickerOpen, setColorPickerOpen] = useState(false)
  const [promotionIds, setPromotionIds] = useState<string[]>([])

  // Generado una sola vez: se usa como ruta en Storage (tshirts/{id}/...) y
  // luego como id definitivo de la fila al crear la camiseta.
  const [tshirtId] = useState(() => (mode === 'create' ? crypto.randomUUID() : ''))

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
      const { url } = await uploadTshirtImage(supabase, tshirtId, file)
      setImageUrl(url)
    } catch (err) {
      setImagePreview(null)
      setState({ error: err instanceof AppError ? err.message : 'No se pudo subir la imagen' })
    } finally {
      setUploadingImage(false)
    }
  }

  // Imágenes adicionales (opcional, solo create): se suben a Storage de
  // inmediato con el mismo helper que la imagen principal/ImageManager —
  // como todavía no existe fila en la base, solo se guarda la URL resultante
  // en estado local; se adjuntan como image(s) reales dentro de
  // createTshirtAction una vez creada la camiseta.
  function handleExtraImages(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (files.length === 0) return

    const pending = files.map((file) => ({
      tempId: crypto.randomUUID(),
      url: null as string | null,
      preview: URL.createObjectURL(file),
      uploading: true,
      file,
    }))
    setExtraImages((prev) => [...prev, ...pending])

    startTransition(async () => {
      const supabase = createClient()
      for (const item of pending) {
        try {
          const { url } = await uploadTshirtImage(supabase, tshirtId, item.file)
          setExtraImages((prev) => prev.map((img) => (img.tempId === item.tempId ? { ...img, url, uploading: false } : img)))
        } catch (err) {
          setState({ error: err instanceof AppError ? err.message : 'No se pudo subir una de las imágenes' })
          setExtraImages((prev) => prev.filter((img) => img.tempId !== item.tempId))
        }
      }
    })
  }

  function removeExtraImage(tempId: string) {
    setExtraImages((prev) => prev.filter((img) => img.tempId !== tempId))
  }

  // Checkbox maestro de un color: no borra las tallas ya marcadas, así que
  // volver a marcarlo restaura la selección anterior.
  function toggleColorEnabled(index: number) {
    setColorRows((prev) => prev.map((row, i) => (i === index ? { ...row, enabled: !row.enabled } : row)))
  }

  function toggleSize(index: number, size: string) {
    setColorRows((prev) =>
      prev.map((row, i) => (i === index ? { ...row, sizes: { ...row.sizes, [size]: !row.sizes[size] } } : row))
    )
  }

  // Color personalizado (ColorPickerModal): se agrega como una fila más de
  // la misma grilla, ya habilitada y con solo la talla elegida marcada — el
  // admin puede seguir marcando más tallas para ese color desde la grilla.
  function handleCreateCustomColor(input: { name: string; hex: string; size: string }) {
    setColorRows((prev) => [...prev, { name: input.name, hex: input.hex, enabled: true, sizes: fullSizeSet(input.size) }])
    setColorPickerOpen(false)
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

    if (categoryIds.length === 0) return setState({ error: 'Selecciona al menos una categoría' })
    if (genderIds.length === 0) return setState({ error: 'Selecciona al menos un género' })

    if (mode === 'create') {
      if (uploadingImage) return setState({ error: 'Espera a que termine de subirse la imagen' })
      if (!imageUrl) return setState({ error: 'La imagen principal es requerida' })
      if (extraImages.some((img) => img.uploading)) {
        return setState({ error: 'Espera a que terminen de subirse las imágenes adicionales' })
      }

      const formData = new FormData()
      formData.set('name', trimmedName)
      formData.set('description', description.trim())
      formData.set('price', price)
      categoryIds.forEach((id) => formData.append('category_ids', id))
      genderIds.forEach((id) => formData.append('gender_ids', id))
      tagIds.forEach((id) => formData.append('tag_ids', id))
      formData.set('tshirt_id', tshirtId)
      formData.set('image_url', imageUrl)
      extraImages.forEach((img) => { if (img.url) formData.append('extra_image_urls', img.url) })
      colorRows.forEach((row) => {
        if (!row.enabled) return
        SIZE_ORDER.forEach((size) => {
          if (!row.sizes[size]) return
          formData.append('variant_colors', row.name)
          formData.append('variant_sizes', size)
        })
      })
      promotionIds.forEach((id) => formData.append('promotion_ids', id))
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
    <form onSubmit={handleSubmit} className="bg-white rounded-2xl border p-6 flex flex-col gap-6">
      <FormAlert error={state.error} success={state.success} />

      {mode === 'create' && (
        <div className="flex flex-col sm:flex-row gap-6 items-start">
          <div className="shrink-0">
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
          </div>

          <div className="flex-1 min-w-0">
            <label className="block text-sm font-medium mb-2">Imágenes adicionales (opcional)</label>
            <div className="flex gap-3 overflow-x-auto pb-1">
              {extraImages.map((img) => (
                <div key={img.tempId} className="relative w-24 h-24 shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={img.preview}
                    onClick={() => img.url && setLightboxSrc(img.url)}
                    className="w-24 h-24 object-cover rounded-xl cursor-pointer"
                    alt="Vista previa"
                  />
                  {img.uploading && (
                    <div className="absolute inset-0 bg-white/60 flex items-center justify-center text-[10px] rounded-xl">
                      Subiendo...
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={img.uploading}
                    onClick={() => removeExtraImage(img.tempId)}
                    className="absolute -top-2 -right-2 bg-black text-white rounded-full p-1 disabled:opacity-50"
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
              <label className="w-24 h-24 shrink-0 border-2 border-dashed border-gray-300 rounded-xl flex flex-col items-center justify-center gap-1 text-gray-400 hover:border-black hover:text-black transition cursor-pointer">
                <Upload size={18} />
                <span className="text-[10px]">Agregar</span>
                <input type="file" accept="image/*" multiple onChange={handleExtraImages} className="hidden" />
              </label>
            </div>
          </div>
        </div>
      )}

      <ImageLightbox src={lightboxSrc} onClose={() => setLightboxSrc(null)} />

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
            placeholder="Ej: 79900"
            className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-2">
            Categorías <span className="text-red-600">*</span>
          </label>
          <ChipMultiSelect
            options={categories.map((category) => ({ id: category.id, label: category.name }))}
            selectedIds={categoryIds}
            onChange={setCategoryIds}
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

      <div>
        <label className="block text-sm font-medium mb-2">Etiquetas</label>
        <ChipMultiSelect
          options={tags.map((tag) => ({ id: tag.id, label: tag.name }))}
          selectedIds={tagIds}
          onChange={setTagIds}
        />
      </div>

      {mode === 'create' && (
        <>
          <div className="border-t pt-6">
            <label className="block text-sm font-medium mb-3">Variantes</label>
            <p className="text-xs text-gray-400 mb-3">
              Empiezan todas seleccionadas. Desmarca el color o la talla que no exista para esta camiseta.
            </p>

            <div className="flex flex-wrap gap-3 mb-4">
              {colorRows.map((row, rowIndex) => (
                <label
                  key={row.name}
                  className={`flex items-center gap-2 border rounded-lg px-3 py-2 cursor-pointer transition ${
                    row.enabled ? 'border-black' : 'border-gray-200 text-gray-400'
                  }`}
                >
                  <input type="checkbox" checked={row.enabled} onChange={() => toggleColorEnabled(rowIndex)} />
                  <span className="w-4 h-4 rounded-full border shrink-0" style={{ backgroundColor: row.hex }} />
                  <span className="text-sm">{row.name}</span>
                </label>
              ))}
              <button
                type="button"
                onClick={() => setColorPickerOpen(true)}
                className="flex items-center gap-1 text-sm border border-dashed rounded-lg px-3 py-2 hover:border-black transition"
              >
                <Plus size={14} /> Otro color
              </button>
            </div>

            <div className="flex flex-col gap-3">
              {colorRows.map(
                (row, rowIndex) =>
                  row.enabled && (
                    <div key={row.name} className="bg-gray-50 rounded-xl p-4">
                      <div className="flex items-center gap-2 mb-3">
                        <span className="w-4 h-4 rounded-full border shrink-0" style={{ backgroundColor: row.hex }} />
                        <span className="text-sm font-medium">{row.name}</span>
                      </div>
                      <div className="flex flex-wrap gap-4">
                        {SIZE_ORDER.map((size) => (
                          <label key={size} className="flex items-center gap-2 text-sm">
                            <input
                              type="checkbox"
                              checked={!!row.sizes[size]}
                              onChange={() => toggleSize(rowIndex, size)}
                            />
                            {size}
                          </label>
                        ))}
                      </div>
                    </div>
                  )
              )}
            </div>
          </div>

          <ColorPickerModal
            open={colorPickerOpen}
            existingNames={colorRows.map((row) => row.name)}
            onCancel={() => setColorPickerOpen(false)}
            onConfirm={handleCreateCustomColor}
          />

          {promotions.length > 0 && (
            <div className="border-t pt-6">
              <label className="block text-sm font-medium mb-2">Promociones (opcional)</label>
              <ChipMultiSelect
                options={promotions.map((promotion) => ({ id: promotion.id, label: promotion.name }))}
                selectedIds={promotionIds}
                onChange={setPromotionIds}
              />
            </div>
          )}
        </>
      )}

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
