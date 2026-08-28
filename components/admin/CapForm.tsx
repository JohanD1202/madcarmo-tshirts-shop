'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { Cap, Category, Gender, Tag } from '@/types/database'
import ChipMultiSelect from '@/components/ui/ChipMultiSelect'
import { createCapAction, updateCapAction } from '@/lib/actions/admin_caps_actions'
import { uploadCapImage } from '@/lib/storage/cap_images_client'
import { parseVariantStockInput, INVALID_STOCK_ERROR } from '@/lib/stock/variant_stock_input'
import { useToast } from '@/contexts/ToastContext'
import { visibleTagsForProductType } from '@/lib/utils/product_type_filter'
import { generateCapSeoText } from '@/lib/seo/seo_generator'
import { sanitizeDescriptionHtml } from '@/lib/utils/rich_description'
import { useSeoDraft } from '@/lib/hooks/useSeoDraft'
import CapColorSwatchPicker from './CapColorSwatchPicker'
import NewProductImagesManager from './NewProductImagesManager'
import SeoManageDraftButton from './SeoManageDraftButton'
import RichTextDescriptionEditor from './RichTextDescriptionEditor'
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
      // Inventario ACTUAL (on_hand) de la única variante de esta gorra —
      // null si todavía no está gestionada (ver getVariantStockMap en
      // stock_service.ts, llamado desde app/admin/gorras/[id]/page.tsx). El
      // input arranca vacío en ese caso, nunca en 0.
      initialStock: number | null
      returnTo?: string
      // CapImagesManager (ver app/admin/gorras/[id]/page.tsx): mismo slot
      // que ocupa NewProductImagesManager en creación.
      images?: React.ReactNode
    }

// Formulario único de Gorras: mismos componentes/validaciones/campos en
// creación y edición (ver TshirtForm.tsx para el razonamiento completo de
// esta unificación) — `mode` decide únicamente qué Server Action dispara el
// submit y qué variante de la sección de imágenes/SEO se monta. Gorras no
// tiene selector de Variantes (talla única 'U', ver createCap en
// caps_service.ts) ni Promociones (no participa de ese sistema en este
// alcance), así que esas dos secciones de TshirtForm/ComboForm no aplican
// acá.
export default function CapForm(props: CapFormProps) {
  const { mode, genders, categories, tags, tagCategoryIds, returnTo } = props
  const initial = props.mode === 'edit' ? props.cap : null
  const images = props.mode === 'edit' ? props.images : null
  const router = useRouter()
  const { showToast } = useToast()

  const [name, setName] = useState(initial?.name ?? '')
  // sanitizeDescriptionHtml también cubre gorras creadas antes de este
  // formato enriquecido — mismo criterio que TshirtForm.tsx.
  const [description, setDescription] = useState(sanitizeDescriptionHtml(initial?.description ?? ''))
  const [price, setPrice] = useState(initial ? String(initial.price) : '')
  const [genderIds, setGenderIds] = useState<string[]>(initial ? [initial.gender_id] : [])
  const [categoryIds, setCategoryIds] = useState<string[]>(initial ? initial.categories.map((c) => c.id) : [])
  const [tagIds, setTagIds] = useState<string[]>(initial ? initial.tags.map((t) => t.id) : [])
  const [colorHex, setColorHex] = useState<string | null>(initial?.color_hex ?? null)
  const [colorName, setColorName] = useState(initial?.color ?? '')
  const [isVisible, setIsVisible] = useState(initial?.is_visible ?? true)
  // "Bajo pedido": propiedad independiente de "Visible en la tienda", mismo
  // contrato que TshirtForm. Default false = comportamiento actual.
  const [madeToOrder, setMadeToOrder] = useState(initial?.made_to_order ?? false)
  const [stock, setStock] = useState(
    props.mode === 'edit' && props.initialStock !== null ? String(props.initialStock) : ''
  )
  const [imageUrls, setImageUrls] = useState<string[]>([])
  const [uploadingImage, setUploadingImage] = useState(false)
  // Solo se usa en creación (ver SeoManageDraftButton más abajo), pero el
  // hook se llama incondicionalmente en ambos modos — reglas de hooks de
  // React.
  const [seoDraft, setSeoDraft] = useSeoDraft(name, generateCapSeoText)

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

    // Una gorra tiene exactamente una variante (talla única 'U') — a
    // diferencia de camisetas, acá no existe el escenario de "variante
    // hermana no tocada", así que el inventario siempre es obligatorio
    // (crear y editar). El servidor vuelve a validar lo mismo.
    if (parseVariantStockInput(stock) === null) return setState({ error: INVALID_STOCK_ERROR })

    if (mode === 'create') {
      if (uploadingImage) return setState({ error: 'Espera a que termine de subirse la imagen' })
      const [imageUrl, secondaryImageUrl, ...extraImageUrls] = imageUrls
      if (!imageUrl) return setState({ error: 'La imagen principal es requerida' })
      if (!secondaryImageUrl) return setState({ error: 'La imagen secundaria es requerida' })
      if (!seoDraft.seoAuto) {
        if (!seoDraft.slug.trim()) return setState({ error: 'El slug es requerido' })
        if (!seoDraft.metaTitle.trim()) return setState({ error: 'El meta title es requerido' })
        if (!seoDraft.metaDescription.trim()) return setState({ error: 'El meta description es requerido' })
      }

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
      extraImageUrls.forEach((url) => formData.append('extra_image_urls', url))
      formData.set('is_visible', String(isVisible))
      formData.set('made_to_order', String(madeToOrder))
      formData.set('stock', stock)
      formData.set('seo_auto', String(seoDraft.seoAuto))
      if (!seoDraft.seoAuto) {
        formData.set('slug', seoDraft.slug.trim())
        formData.set('meta_title', seoDraft.metaTitle.trim())
        formData.set('meta_description', seoDraft.metaDescription.trim())
      }
      startTransition(async () => {
        const result = await createCapAction({}, formData)
        if (result.error) {
          setState(result)
          return
        }

        showToast(result.success ?? 'Gorra creada correctamente')
        router.push(returnTo || '/admin/gorras')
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
    if (madeToOrder !== initial!.made_to_order) formData.set('made_to_order', String(madeToOrder))
    formData.set('stock', stock)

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

  const cardClass = 'bg-white dark:bg-gray-900 dark:border-gray-800 rounded-2xl border p-6 flex flex-col gap-6'

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-8">
      {mode === 'edit' ? images : (
        <div className={cardClass}>
          <h2 className="font-semibold -mb-2">Imágenes</h2>
          <NewProductImagesManager
            productId={capId}
            uploadFn={uploadCapImage}
            onImagesChange={setImageUrls}
            onUploadingChange={setUploadingImage}
            onError={(message) => setState({ error: message })}
          />
        </div>
      )}

      <div className={cardClass}>
        <FormAlert error={state.error} success={state.success} />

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
          <RichTextDescriptionEditor
            value={description}
            onChange={setDescription}
            placeholder="Descripción de la gorra..."
            rows={3}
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

          <div className="flex flex-col gap-2 pb-3">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={isVisible}
                onChange={(e) => setIsVisible(e.target.checked)}
                className="rounded"
              />
              Visible en la tienda
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={madeToOrder}
                onChange={(e) => setMadeToOrder(e.target.checked)}
                className="rounded"
              />
              Bajo pedido
            </label>
          </div>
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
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

          <div>
            <label className="block text-sm font-medium mb-2">
              Inventario <span className="text-red-600 dark:text-red-400">*</span>
            </label>
            <input
              type="text"
              inputMode="numeric"
              value={stock}
              onChange={(e) => setStock(e.target.value)}
              placeholder="Ej: 10"
              className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm bg-white dark:bg-gray-900 dark:border-gray-700 dark:text-gray-100 dark:focus:ring-gray-400"
            />
          </div>
        </div>
      </div>

      {mode === 'create' && (
        <div className={cardClass}>
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold">SEO</h2>
              <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">
                Se genera automáticamente a partir del nombre. Puedes personalizarlo desde &quot;Modificar SEO&quot;.
              </p>
            </div>
            <SeoManageDraftButton
              entityLabel="gorra"
              name={name}
              value={seoDraft}
              onChange={setSeoDraft}
              generateAuto={generateCapSeoText}
            />
          </div>
        </div>
      )}

      <button
        type="submit"
        disabled={isPending || uploadingImage}
        className="w-full bg-black text-white py-3 rounded-lg hover:bg-gray-800 transition disabled:opacity-50 text-sm font-medium"
      >
        {uploadingImage ? 'Subiendo imagen...' : isPending ? 'Guardando...' : mode === 'create' ? 'Crear gorra' : 'Guardar cambios'}
      </button>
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
