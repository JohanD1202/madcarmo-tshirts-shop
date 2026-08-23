'use client'

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { Combo, Category, Gender, Promotion, Tag } from '@/types/database'
import ChipMultiSelect from '@/components/ui/ChipMultiSelect'
import { createComboAction, updateComboAction } from '@/lib/actions/admin_combos_actions'
import { uploadComboImage } from '@/lib/storage/combo_images_client'
import { useToast } from '@/contexts/ToastContext'
import { visibleTagsForProductType } from '@/lib/utils/product_type_filter'
import { generateComboDescription, type ComboDescriptionItem } from '@/lib/utils/combo_description'
import { formatDraftComboAvailability, isDraftComboOutOfStock, type DraftComboAvailability } from '@/lib/combos/combo_draft_availability'
import { generateComboSeoText } from '@/lib/seo/seo_generator'
import { escapePlainTextToHtml, sanitizeDescriptionHtml } from '@/lib/utils/rich_description'
import { useSeoDraft } from '@/lib/hooks/useSeoDraft'
import ComboProductsPicker, { type ComboProductsPickerHandle, type ComboProductsPickerResolvedItem } from './ComboProductsPicker'
import NewProductImagesManager from './NewProductImagesManager'
import NewPromotionPicker from './NewPromotionPicker'
import SeoManageDraftButton from './SeoManageDraftButton'
import RichTextDescriptionEditor from './RichTextDescriptionEditor'
import FormAlert from './FormAlert'

type ComboFormProps =
  | {
      mode: 'create'
      genders: Gender[]
      categories: Category[]
      tags: Tag[]
      // tag_id -> category_id[] (ver getAllCategoryTagIds) — mismo criterio
      // que CapForm/TshirtForm, reutilizado tal cual.
      tagCategoryIds: Record<string, string[]>
      // Promociones activas disponibles para aplicar de una vez al crear
      // (ver NewPromotionPicker) — mismo criterio que TshirtForm.
      availablePromotions: Promotion[]
      returnTo?: string
    }
  | {
      mode: 'edit'
      genders: Gender[]
      categories: Category[]
      tags: Tag[]
      tagCategoryIds: Record<string, string[]>
      combo: Combo
      returnTo?: string
      // ComboImagesManager (ver app/admin/combos/[id]/page.tsx): mismo slot
      // que ocupa NewProductImagesManager en creación.
      images?: React.ReactNode
    }

// true si ambos arrays contienen exactamente los mismos ids (sin importar
// el orden) — mismo criterio que sameIds en TshirtForm.tsx/CapForm.tsx.
function sameIds(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false
  const setB = new Set(b)
  return a.every((id) => setB.has(id))
}

// true si ambos conjuntos de items del combo (id + quantity) son
// exactamente iguales, sin importar el orden.
function sameItems(a: { id: string; quantity: number }[], b: { id: string; quantity: number }[]): boolean {
  if (a.length !== b.length) return false
  const mapB = new Map(b.map((item) => [item.id, item.quantity]))
  return a.every((item) => mapB.get(item.id) === item.quantity)
}

// Mismo criterio que sameItems, pero también compara `color` — usado solo
// para camisetas (ver ComboTshirtItem.color): cambiar únicamente el color de
// una camiseta ya incluida (sin tocar cantidad ni qué camisetas/gorras
// componen el combo) debe seguir marcando 'items_touched' en el submit de
// edición, o ese cambio nunca llegaría a updateComboAction.
function sameTshirtItems(
  a: { id: string; quantity: number; color: string | null }[],
  b: { id: string; quantity: number; color: string | null }[]
): boolean {
  if (a.length !== b.length) return false
  const mapB = new Map(b.map((item) => [item.id, item]))
  return a.every((item) => {
    const other = mapB.get(item.id)
    return other !== undefined && other.quantity === item.quantity && other.color === item.color
  })
}

// Formulario único de Combos: mismos componentes/validaciones/campos en
// creación y edición (ver TshirtForm.tsx para el razonamiento completo de
// esta unificación) — `mode` decide únicamente qué Server Action dispara el
// submit y qué variante de las secciones de imágenes/promociones/SEO se
// monta. ComboProductsPicker (productos incluidos) ya funcionaba igual en
// ambos modos desde antes, así que no cambia acá.
export default function ComboForm(props: ComboFormProps) {
  const { mode, genders, categories, tags, tagCategoryIds, returnTo } = props
  const initial = props.mode === 'edit' ? props.combo : null
  const images = props.mode === 'edit' ? props.images : null
  const availablePromotions = props.mode === 'create' ? props.availablePromotions : []
  const router = useRouter()
  const { showToast } = useToast()

  const [name, setName] = useState(initial?.name ?? '')
  // sanitizeDescriptionHtml también cubre combos creados antes de este
  // formato enriquecido — mismo criterio que TshirtForm.tsx/CapForm.tsx.
  const [description, setDescription] = useState(sanitizeDescriptionHtml(initial?.description ?? ''))
  const [price, setPrice] = useState(initial ? String(initial.price) : '')
  const [genderIds, setGenderIds] = useState<string[]>(initial ? [initial.gender_id] : [])
  const [categoryIds, setCategoryIds] = useState<string[]>(initial ? initial.categories.map((c) => c.id) : [])
  const [tagIds, setTagIds] = useState<string[]>(initial ? initial.tags.map((t) => t.id) : [])
  const [isVisible, setIsVisible] = useState(initial?.is_visible ?? true)
  const productsPickerRef = useRef<ComboProductsPickerHandle>(null)
  const initialTshirtItems = useMemo(
    () =>
      initial
        ? initial.combo_tshirt_items.map((item) => ({
            id: item.tshirt_id,
            reference: item.tshirt.reference,
            name: item.tshirt.name,
            color: item.color,
          }))
        : [],
    [initial]
  )
  const initialCapItems = useMemo(
    () =>
      initial
        ? initial.combo_cap_items.map((item) => ({ id: item.cap_id, reference: item.cap.reference, name: item.cap.name, color: item.cap.color }))
        : [],
    [initial]
  )

  // Autogeneración de Descripción a partir de los productos incluidos (ver
  // lib/utils/combo_description.ts) — productDescItems lo mantiene
  // actualizado ComboProductsPicker vía onItemsChange (ver más abajo) cada
  // vez que cambia qué camisetas/gorras tienen referencia válida.
  const [productDescItems, setProductDescItems] = useState<{ tshirts: ComboDescriptionItem[]; caps: ComboDescriptionItem[] }>(() => ({
    tshirts: initialTshirtItems.map((item) => ({ name: item.name, reference: item.reference })),
    caps: initialCapItems.map((item) => ({ name: item.name, reference: item.reference })),
  }))
  // Identidad estable entre renders (deps []): así el useEffect de
  // ComboProductsPicker que dispara onItemsChange no se reactiva solo
  // porque ComboForm volvió a renderizar (evita un loop de efectos).
  const handleItemsChange = useCallback((tshirts: ComboProductsPickerResolvedItem[], caps: ComboProductsPickerResolvedItem[]) => {
    setProductDescItems({ tshirts, caps })
  }, [])

  // "Combos disponibles" (ver lib/combos/combo_draft_availability.ts):
  // calculado por ComboProductsPicker (tiene acceso al inventario real de
  // cada camiseta/gorra incluida) y reportado acá para renderizarse justo
  // antes de Descripción — mismo puente que productDescItems/
  // handleItemsChange más arriba.
  const [draftAvailability, setDraftAvailability] = useState<DraftComboAvailability>({ status: 'loading' })
  const handleAvailabilityChange = useCallback((result: DraftComboAvailability) => {
    setDraftAvailability(result)
  }, [])
  // generateComboDescription sigue devolviendo texto plano (con \n) — se
  // convierte a HTML (escapado + \n → <br>) para viajar por el mismo canal
  // que persiste `description` (ver RichTextDescriptionEditor.tsx y
  // sanitizeDescriptionHtml en lib/utils/rich_description.ts), en vez de
  // mezclar dos formatos distintos en el mismo estado.
  const autoDescription = useMemo(
    () => escapePlainTextToHtml(generateComboDescription(productDescItems.tshirts, productDescItems.caps)),
    [productDescItems]
  )
  // Arranca en el HTML que generarían los productos YA guardados (o '' al
  // crear) — así el primer render de este efecto solo autocompleta si
  // `description` sigue siendo exactamente ese texto (nunca tocado a mano).
  // Ver el useEffect de abajo para la lógica completa de "autogenerar hasta
  // que el admin diverja manualmente".
  const lastAutoDescriptionRef = useRef(
    escapePlainTextToHtml(
      generateComboDescription(
        initialTshirtItems.map((item) => ({ name: item.name, reference: item.reference })),
        initialCapItems.map((item) => ({ name: item.name, reference: item.reference }))
      )
    )
  )

  // Si `description` sigue siendo igual al último texto autogenerado (el
  // admin no lo tocó a mano desde entonces), lo actualiza al nuevo texto.
  // Si el admin ya lo había editado manualmente, NO lo pisa — pero igual
  // actualiza la referencia de "último autogenerado" para que un cambio de
  // productos posterior se siga comparando contra el valor más reciente, no
  // contra uno viejo.
  useEffect(() => {
    // Se captura el valor VIEJO del ref en una constante antes de pisarlo:
    // el updater de setDescription lo lee React más tarde (no en el mismo
    // tick), así que si comparara contra `lastAutoDescriptionRef.current`
    // directamente ya vería el valor NUEVO (mutado más abajo) en vez del
    // viejo, y la comparación "¿seguía siendo el autogenerado anterior?"
    // daría siempre falso.
    const previousAutoDescription = lastAutoDescriptionRef.current
    lastAutoDescriptionRef.current = autoDescription
    setDescription((current) => (current === previousAutoDescription ? autoDescription : current))
  }, [autoDescription])

  const [imageUrls, setImageUrls] = useState<string[]>([])
  const [uploadingImage, setUploadingImage] = useState(false)
  const [selectedPromotionId, setSelectedPromotionId] = useState<string | null>(null)
  // Solo se usa en creación (ver SeoManageDraftButton más abajo), pero el
  // hook se llama incondicionalmente en ambos modos — reglas de hooks de
  // React.
  const [seoDraft, setSeoDraft] = useSeoDraft(name, generateComboSeoText)

  // Generado una sola vez: se usa como ruta en Storage (combos/{id}/...) y
  // luego como id definitivo de la fila al crear el combo.
  const [comboId] = useState(() => (mode === 'create' ? crypto.randomUUID() : ''))

  const [state, setState] = useState<{ error?: string; success?: string }>({})
  const [isPending, startTransition] = useTransition()

  const visibleTags = useMemo(
    () => visibleTagsForProductType(tags, tagCategoryIds, categoryIds, 'combo'),
    [tags, tagCategoryIds, categoryIds]
  )

  function handleCategoryChange(ids: string[]) {
    setCategoryIds(ids)
    const stillValid = new Set(visibleTagsForProductType(tags, tagCategoryIds, ids, 'combo').map((tag) => tag.id))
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

    if (categoryIds.length === 0) return setState({ error: 'Selecciona una colección' })

    const productsData = productsPickerRef.current!.getData()
    if (!productsData.isValid) {
      return setState({ error: productsData.errorMessage ?? 'Revisa los productos incluidos en el combo' })
    }
    const { tshirtItems, capItems, sizes } = productsData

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
      sizes.forEach((s) => formData.append('sizes', s))
      categoryIds.forEach((id) => formData.append('category_ids', id))
      tagIds.forEach((id) => formData.append('tag_ids', id))
      formData.set('tshirt_items', JSON.stringify(tshirtItems))
      formData.set('cap_items', JSON.stringify(capItems))
      formData.set('combo_id', comboId)
      formData.set('image_url', imageUrl)
      formData.set('secondary_image_url', secondaryImageUrl)
      extraImageUrls.forEach((url) => formData.append('extra_image_urls', url))
      formData.set('is_visible', String(isVisible))
      formData.set('seo_auto', String(seoDraft.seoAuto))
      if (!seoDraft.seoAuto) {
        formData.set('slug', seoDraft.slug.trim())
        formData.set('meta_title', seoDraft.metaTitle.trim())
        formData.set('meta_description', seoDraft.metaDescription.trim())
      }
      if (selectedPromotionId) formData.set('promotion_id', selectedPromotionId)

      startTransition(async () => {
        const result = await createComboAction({}, formData)
        if (result.error) {
          setState(result)
          return
        }

        showToast(result.success ?? 'Combo creado correctamente')
        router.push(returnTo || '/admin/combos')
      })
      return
    }

    const formData = new FormData()
    formData.set('id', initial!.id)
    if (trimmedName !== initial!.name) formData.set('name', trimmedName)
    if (description.trim() !== (initial!.description ?? '')) formData.set('description', description.trim())
    if (priceNumber !== initial!.price) formData.set('price', price)
    if (genderId !== initial!.gender_id) formData.set('gender_id', genderId)
    if (!sameIds(categoryIds, initial!.categories.map((c) => c.id))) {
      categoryIds.forEach((id) => formData.append('category_ids', id))
    }
    if (!sameIds(tagIds, initial!.tags.map((t) => t.id))) {
      formData.set('tag_ids_touched', '1')
      tagIds.forEach((id) => formData.append('tag_ids', id))
    }

    const initialTshirtItemsForDiff = initial!.combo_tshirt_items.map((item) => ({ id: item.tshirt_id, quantity: item.quantity, color: item.color }))
    const initialCapItemsForDiff = initial!.combo_cap_items.map((item) => ({ id: item.cap_id, quantity: item.quantity }))
    if (
      !sameTshirtItems(tshirtItems, initialTshirtItemsForDiff) ||
      !sameItems(capItems, initialCapItemsForDiff) ||
      !sameIds(sizes, initial!.sizes)
    ) {
      formData.set('items_touched', '1')
      sizes.forEach((s) => formData.append('sizes', s))
      formData.set('tshirt_items', JSON.stringify(tshirtItems))
      formData.set('cap_items', JSON.stringify(capItems))
    }

    if (isVisible !== initial!.is_visible) formData.set('is_visible', String(isVisible))

    startTransition(async () => {
      const result = await updateComboAction({}, formData)
      if (result.error) {
        setState(result)
        return
      }

      setState(result)
      showToast(result.success ?? 'Cambios guardados')
      router.push(returnTo || '/admin/combos')
    })
  }

  const cardClass = 'bg-white dark:bg-gray-900 dark:border-gray-800 rounded-2xl border p-6 flex flex-col gap-6'

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-8">
      {mode === 'edit' ? images : (
        <div className={cardClass}>
          <h2 className="font-semibold -mb-2">Imágenes</h2>
          <NewProductImagesManager
            productId={comboId}
            uploadFn={uploadComboImage}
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
            placeholder="Ej: Combo Verano — Camiseta + Gorra"
            className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm bg-white dark:bg-gray-900 dark:border-gray-700 dark:text-gray-100 dark:focus:ring-gray-400"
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

          <label className="flex items-center gap-2 text-sm pb-3">
            <input
              type="checkbox"
              checked={isVisible}
              onChange={(e) => setIsVisible(e.target.checked)}
              className="rounded"
            />
            Visible en la tienda
          </label>
        </div>

        <div>
          <label className="block text-sm font-medium mb-2">
            Colección <span className="text-red-600 dark:text-red-400">*</span>
          </label>
          {categories.length === 0 ? (
            <p className="text-sm text-gray-400 dark:text-gray-500">No existen colecciones para Combos todavía.</p>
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
            placeholder="Ej: 129900"
            className="w-full border rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm bg-white dark:bg-gray-900 dark:border-gray-700 dark:text-gray-100 dark:focus:ring-gray-400 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-2">
            Productos incluidos <span className="text-red-600 dark:text-red-400">*</span>
          </label>
          <ComboProductsPicker
            ref={productsPickerRef}
            initialTshirtItems={initialTshirtItems}
            initialCapItems={initialCapItems}
            initialSizes={initial?.sizes ?? []}
            comboId={initial?.id}
            onItemsChange={handleItemsChange}
            onAvailabilityChange={handleAvailabilityChange}
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-2">Combos disponibles</label>
          <input
            type="text"
            readOnly
            disabled
            value={formatDraftComboAvailability(draftAvailability)}
            className="w-full border border-gray-200 dark:border-gray-800 rounded-lg px-4 py-3 outline-none text-sm bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400 cursor-not-allowed"
          />
          {isDraftComboOutOfStock(draftAvailability) && (
            <p className="text-xs text-red-600 dark:text-red-400 mt-2">
              Agotado — no hay unidades suficientes de alguno de los productos incluidos para armar un combo completo con la talla seleccionada.
            </p>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium mb-2">Descripción</label>
          <RichTextDescriptionEditor
            value={description}
            onChange={setDescription}
            placeholder="Se genera automáticamente a partir de los productos incluidos — también puedes escribirla a mano."
            rows={5}
          />
        </div>
      </div>

      {mode === 'create' && (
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
              entityLabel="combo"
              name={name}
              value={seoDraft}
              onChange={setSeoDraft}
              generateAuto={generateComboSeoText}
            />
          </div>
        </div>
      )}

      <button
        type="submit"
        disabled={isPending || uploadingImage}
        className="w-full bg-black text-white py-3 rounded-lg hover:bg-gray-800 transition disabled:opacity-50 text-sm font-medium"
      >
        {uploadingImage ? 'Subiendo imagen...' : isPending ? 'Guardando...' : mode === 'create' ? 'Crear combo' : 'Guardar cambios'}
      </button>
    </form>
  )
}
