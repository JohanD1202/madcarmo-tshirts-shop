'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { Category, Gender, Promotion, Tag, Tshirt } from '@/types/database'
import ChipMultiSelect from '@/components/ui/ChipMultiSelect'
import {
  createTshirtAction,
  updateTshirtAction,
  addVariantAction,
  deleteVariantAction,
  checkTshirtVariantsDeletableAction,
} from '@/lib/actions/admin_tshirts_actions'
import { setTshirtVariantStockAction } from '@/lib/actions/admin_stock_actions'
import { uploadTshirtImage } from '@/lib/storage/tshirt_images_client'
import { useToast } from '@/contexts/ToastContext'
import { getVisibleTags, pruneTagIdsForCategories } from '@/lib/utils/category_tag_filter'
import { SIZE_ORDER } from '@/lib/constants/size_order'
import { DEFAULT_TSHIRT_CREATE_COLORS } from '@/lib/constants/tshirt_defaults'
import { parseVariantStockInput, INVALID_STOCK_ERROR } from '@/lib/stock/variant_stock_input'
import { generateTshirtSeoText } from '@/lib/seo/seo_generator'
import { sanitizeDescriptionHtml } from '@/lib/utils/rich_description'
import { useSeoDraft } from '@/lib/hooks/useSeoDraft'
import TshirtVariantsManager from './TshirtVariantsManager'
import type { DraftVariant } from './BulkVariantsPicker'
import NewProductImagesManager from './NewProductImagesManager'
import NewPromotionPicker from './NewPromotionPicker'
import SeoManageDraftButton from './SeoManageDraftButton'
import RichTextDescriptionEditor from './RichTextDescriptionEditor'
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
      // Promociones activas disponibles para aplicar de una vez al crear
      // (ver NewPromotionPicker) — sin sección de "heredadas" (no aplica
      // todavía: el producto no tiene categoría/etiqueta/género persistidos
      // contra los cuales calcularla).
      availablePromotions: Promotion[]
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
      // Inventario ACTUAL (on_hand) de cada variante de esta camiseta, por
      // variant_id — solo trae las que ya están gestionadas (ver
      // getVariantStockMap en stock_service.ts, llamado desde
      // app/admin/camisetas/[id]/page.tsx). Una variante ausente acá sigue
      // "no gestionada": el draft la prellena con stock vacío, nunca con 0.
      initialVariantStock: Record<string, number>
      returnTo?: string
      // TshirtImagesManager (ver app/admin/camisetas/[id]/page.tsx): mismo
      // slot que ocupa NewProductImagesManager en creación.
      images?: React.ReactNode
      // TshirtPromotionsPanel: mismo slot que ocupa NewPromotionPicker en
      // creación. La sección de Variantes NO se recibe como children —
      // TshirtForm la renderiza directamente en ambos modos (ver
      // TshirtVariantsManager más abajo) porque necesita poseer su estado en
      // borrador para poder persistirlo recién al enviar "Guardar".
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

function variantKey(color: string, size: string): string {
  return `${color.trim().toLowerCase()}::${size}`
}

// Compara el borrador de variantes (editado libremente en pantalla, sin
// tocar el servidor) contra las variantes reales de la camiseta — mismo
// criterio de igualdad (color normalizado + talla) que ya usa
// BulkVariantsPicker/TshirtVariantsManager para agrupar. Se llama una sola
// vez, al enviar "Guardar cambios" (ver handleSubmit), nunca en cada click.
function diffVariants(
  original: { id: string; color: string; size: string }[],
  draft: DraftVariant[]
): { toAdd: DraftVariant[]; toRemove: { id: string; color: string; size: string }[] } {
  const draftKeys = new Set(draft.map((v) => variantKey(v.color, v.size)))
  const originalKeys = new Set(original.map((v) => variantKey(v.color, v.size)))

  return {
    toAdd: draft.filter((v) => !originalKeys.has(variantKey(v.color, v.size))),
    toRemove: original.filter((v) => !draftKeys.has(variantKey(v.color, v.size))),
  }
}

const DEFAULT_CREATE_VARIANTS: DraftVariant[] = DEFAULT_TSHIRT_CREATE_COLORS.flatMap((color) =>
  SIZE_ORDER.map((size) => ({ color, size, stock: '' }))
)

// Formulario único de Camisetas: mismos componentes/validaciones/campos en
// creación y edición (ver AGENTS.md de la tarea "unificar creación") —
// `mode` decide únicamente qué Server Action dispara el submit y qué
// variante de cada sección se monta (NewProductImagesManager/
// NewPromotionPicker/SeoManageDraftButton en creación, con estado propio que
// viaja recién al crear; TshirtImagesManager/TshirtPromotionsPanel/
// SeoManageButton en edición, que persisten de inmediato porque la fila ya
// existe). Ya no hay paso intermedio de "crear básico → completar en
// edición": todo lo que ofrece Editar está disponible en la misma pantalla
// de creación (los campos de SEO quedan ocultos hasta abrir "Modificar SEO",
// ver SeoManageDraftButton.tsx). Al guardar, "Crear camiseta" vuelve al
// listado (returnTo) en vez de abrir Editar — ver handleSubmit.
export default function TshirtForm(props: TshirtFormProps) {
  const { mode, categories, genders, tags, tagCategoryIds, returnTo } = props
  const initial = props.mode === 'edit' ? props.tshirt : null
  const initialVariantStock = props.mode === 'edit' ? props.initialVariantStock : {}
  const images = props.mode === 'edit' ? props.images : null
  const children = props.mode === 'edit' ? props.children : null
  const availablePromotions = props.mode === 'create' ? props.availablePromotions : []
  const router = useRouter()
  const { showToast } = useToast()

  const [name, setName] = useState(initial?.name ?? '')
  // sanitizeDescriptionHtml también cubre camisetas creadas antes de este
  // formato enriquecido (texto plano, posiblemente con `<`/`&` sueltos) —
  // así RichTextDescriptionEditor siempre recibe HTML válido, nunca texto
  // crudo sin escapar.
  const [description, setDescription] = useState(sanitizeDescriptionHtml(initial?.description ?? ''))
  const [price, setPrice] = useState(initial ? String(initial.price) : '')
  const [categoryIds, setCategoryIds] = useState<string[]>(initial ? initial.categories.map((c) => c.id) : [])
  const [genderIds, setGenderIds] = useState<string[]>(initial ? initial.genders.map((g) => g.id) : [])
  const [tagIds, setTagIds] = useState<string[]>(initial ? initial.tags.map((t) => t.id) : [])
  const [isVisible, setIsVisible] = useState(initial?.is_visible ?? true)
  // "Bajo pedido": propiedad independiente de "Visible en la tienda". Si el
  // producto no está marcado, se comporta exactamente igual que hoy — el
  // default es false (mismo default que la columna en base de datos).
  const [madeToOrder, setMadeToOrder] = useState(initial?.made_to_order ?? false)
  // Borrador de variantes: vive acá, junto con el resto del formulario, y
  // solo se persiste en handleSubmit — en creación arranca precargado con la
  // misma matriz por defecto que antes generaba el servidor
  // (DEFAULT_TSHIRT_CREATE_COLORS × SIZE_ORDER), ahora editable en pantalla
  // antes de guardar en vez de recién después, ya creada la camiseta.
  const [variantsDraft, setVariantsDraft] = useState<DraftVariant[]>(
    initial
      ? initial.tshirt_variants.map((v) => ({
          color: v.color,
          size: v.size,
          stock: initialVariantStock[v.id] !== undefined ? String(initialVariantStock[v.id]) : '',
        }))
      : DEFAULT_CREATE_VARIANTS
  )
  const [imageUrls, setImageUrls] = useState<string[]>([])
  const [uploadingImage, setUploadingImage] = useState(false)
  const [selectedPromotionId, setSelectedPromotionId] = useState<string | null>(null)
  // Solo se usa en creación (ver SeoManageDraftButton más abajo), pero el
  // hook se llama incondicionalmente en ambos modos — reglas de hooks de
  // React — sin costo real en edición, donde su resultado simplemente no se
  // renderiza.
  const [seoDraft, setSeoDraft] = useSeoDraft(name, generateTshirtSeoText)

  // Generado una sola vez: se usa como ruta en Storage (tshirts/{id}/...) y
  // luego como id definitivo de la fila al crear la camiseta.
  const [tshirtId] = useState(() => (mode === 'create' ? crypto.randomUUID() : ''))

  const [state, setState] = useState<{ error?: string; success?: string }>({})
  const [isPending, startTransition] = useTransition()

  // Filtrado de etiquetas por categoría(s) seleccionada(s) — lógica
  // compartida con BulkGlobalConfigForm (Carga Masiva), ver
  // lib/utils/category_tag_filter.ts.
  const visibleTags = getVisibleTags(tags, tagCategoryIds, categoryIds)

  function handleCategoryIdsChange(newCategoryIds: string[]) {
    setCategoryIds(newCategoryIds)
    setTagIds((prev) => pruneTagIdsForCategories(tags, tagCategoryIds, newCategoryIds, prev))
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

    if (categoryIds.length === 0) return setState({ error: 'Selecciona una colección' })
    if (genderIds.length === 0) return setState({ error: 'Selecciona un género' })

    if (mode === 'create') {
      // En creación, TODA variante es nueva: el inventario es obligatorio
      // para cada una (feedback inmediato acá; createTshirtAction vuelve a
      // validarlo server-side como defensa en profundidad).
      for (const variant of variantsDraft) {
        if (parseVariantStockInput(variant.stock) === null) {
          return setState({ error: `${variant.color} ${variant.size}: ${INVALID_STOCK_ERROR}` })
        }
      }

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
      categoryIds.forEach((id) => formData.append('category_ids', id))
      genderIds.forEach((id) => formData.append('gender_ids', id))
      tagIds.forEach((id) => formData.append('tag_ids', id))
      formData.set('tshirt_id', tshirtId)
      formData.set('image_url', imageUrl)
      formData.set('secondary_image_url', secondaryImageUrl)
      extraImageUrls.forEach((url) => formData.append('extra_image_urls', url))
      formData.set('variants', JSON.stringify(variantsDraft))
      formData.set('is_visible', String(isVisible))
      formData.set('made_to_order', String(madeToOrder))
      formData.set('seo_auto', String(seoDraft.seoAuto))
      if (!seoDraft.seoAuto) {
        formData.set('slug', seoDraft.slug.trim())
        formData.set('meta_title', seoDraft.metaTitle.trim())
        formData.set('meta_description', seoDraft.metaDescription.trim())
      }
      if (selectedPromotionId) formData.set('promotion_id', selectedPromotionId)

      startTransition(async () => {
        const result = await createTshirtAction({}, formData)
        if (result.error) {
          setState(result)
          return
        }

        showToast(result.success ?? 'Camiseta creada correctamente')
        router.push(returnTo || '/admin/camisetas')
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
    if (madeToOrder !== initial!.made_to_order) formData.set('made_to_order', String(madeToOrder))

    // Variantes: se diffea el borrador contra las variantes reales recién
    // acá, al enviar — nunca antes. addVariantAction/deleteVariantAction son
    // las MISMAS acciones que ya existían (ninguna lógica de servidor
    // nueva), solo que ahora se llaman todas juntas en el submit en vez de
    // una por click.
    const { toAdd, toRemove } = diffVariants(initial!.tshirt_variants, variantsDraft)
    const editTshirtId = initial!.id

    // Variantes nuevas: el inventario es obligatorio (mismo criterio que
    // creación). Variantes que NO cambiaron de color/talla conservan su id
    // real — si el admin les puso/cambió un valor, se actualiza puntual
    // (setTshirtVariantStockAction, la action ya existente de
    // /admin/stock); si las deja vacías, NO se bloquea el guardado ni se
    // les inventa un 0 — siguen exactamente como estaban (gestionadas con
    // su valor actual, o no gestionadas).
    for (const variant of toAdd) {
      if (parseVariantStockInput(variant.stock) === null) {
        return setState({ error: `${variant.color} ${variant.size}: ${INVALID_STOCK_ERROR}` })
      }
    }

    const originalIdByKey = new Map(initial!.tshirt_variants.map((v) => [variantKey(v.color, v.size), v.id]))
    const unchangedStockUpdates: { id: string; stock: number }[] = []
    for (const variant of variantsDraft) {
      if (variant.stock === '') continue
      const id = originalIdByKey.get(variantKey(variant.color, variant.size))
      if (!id) continue // es una variante nueva (toAdd), ya se maneja arriba
      const stock = parseVariantStockInput(variant.stock)
      if (stock === null) {
        return setState({ error: `${variant.color} ${variant.size}: ${INVALID_STOCK_ERROR}` })
      }
      unchangedStockUpdates.push({ id, stock })
    }

    function addOneVariant(color: string, size: string, stock: string) {
      const variantFormData = new FormData()
      variantFormData.set('tshirtId', editTshirtId)
      variantFormData.set('color', color)
      variantFormData.set('size', size)
      variantFormData.set('stock', stock)
      return addVariantAction({}, variantFormData)
    }

    startTransition(async () => {
      // Pre-chequeo ANTES de tocar nada: si alguna variante a quitar ya
      // forma parte de un pedido, se aborta el envío completo acá —
      // updateTshirtAction/addVariantAction/deleteVariantAction ni siquiera
      // se llaman, así el guardado nunca queda a medias (nombre/precio
      // actualizado pero una variante bloqueada, u otras variantes ya
      // borradas mientras una se rechaza). Mismo guard que usa
      // deleteVariantAction por su cuenta (ver assertTshirtVariantsDeletable
      // en tshirts_service.ts) — defensa en profundidad, no un criterio
      // distinto.
      if (toRemove.length > 0) {
        const guardResult = await checkTshirtVariantsDeletableAction(toRemove.map((v) => v.id))
        if (guardResult.error) {
          setState(guardResult)
          return
        }
      }

      const [updateResult, ...variantResults] = await Promise.all([
        updateTshirtAction({}, formData),
        ...toRemove.map((v) => deleteVariantAction(v.id, editTshirtId)),
        ...toAdd.map((v) => addOneVariant(v.color, v.size, v.stock)),
        ...unchangedStockUpdates.map((v) => setTshirtVariantStockAction(v.id, v.stock)),
      ])

      if (updateResult.error) {
        setState(updateResult)
        return
      }

      const variantError = variantResults.find((r) => r.error)?.error
      if (variantError) {
        setState({ error: variantError })
        return
      }

      setState(updateResult)
      showToast(updateResult.success ?? 'Cambios guardados')
      router.push(returnTo || '/admin/camisetas')
    })
  }

  const cardClass = 'bg-white dark:bg-gray-900 dark:border-gray-800 rounded-2xl border p-6 flex flex-col gap-6'

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-8">
      {mode === 'edit' ? images : (
        <div className={cardClass}>
          <h2 className="font-semibold -mb-2">Imágenes</h2>
          <NewProductImagesManager
            productId={tshirtId}
            uploadFn={uploadTshirtImage}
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
            placeholder="Ej: Camiseta Bad Bunny - Un verano sin ti"
            className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm bg-white dark:bg-gray-900 dark:border-gray-700 dark:text-gray-100 dark:focus:ring-gray-400"
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-2">Descripción</label>
          <RichTextDescriptionEditor
            value={description}
            onChange={setDescription}
            placeholder="Descripción de la camiseta..."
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
              Colección <span className="text-red-600 dark:text-red-400">*</span>
            </label>
            <ChipMultiSelect
              options={categories.map((category) => ({ id: category.id, label: category.name }))}
              selectedIds={categoryIds}
              onChange={handleCategoryIdsChange}
              singleSelect
            />
          </div>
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
      </div>

      <TshirtVariantsManager value={variantsDraft} onChange={setVariantsDraft} />

      {mode === 'edit' ? children : (
        <div className={cardClass}>
          <h2 className="font-semibold -mb-2">Promociones</h2>
          <NewPromotionPicker
            availablePromotions={availablePromotions}
            selectedId={selectedPromotionId}
            onChange={setSelectedPromotionId}
          />
        </div>
      )}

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
              entityLabel="camiseta"
              name={name}
              value={seoDraft}
              onChange={setSeoDraft}
              generateAuto={generateTshirtSeoText}
            />
          </div>
        </div>
      )}

      <button
        type="submit"
        disabled={isPending || uploadingImage}
        className="w-full bg-black text-white py-3 rounded-lg hover:bg-gray-800 transition disabled:opacity-50 text-sm font-medium"
      >
        {uploadingImage ? 'Subiendo imagen...' : isPending ? 'Guardando...' : mode === 'create' ? 'Crear camiseta' : 'Guardar cambios'}
      </button>
    </form>
  )
}
