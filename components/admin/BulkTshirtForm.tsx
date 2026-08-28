'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Upload } from 'lucide-react'
import type { Category, Gender, Promotion, Tag } from '@/types/database'
import { createClient } from '@/lib/supabase/client'
import { uploadTshirtImage } from '@/lib/storage/tshirt_images_client'
import { AppError } from '@/lib/errors/app_error'
import { useToast } from '@/contexts/ToastContext'
import { SIZE_ORDER } from '@/lib/constants/size_order'
import { KNOWN_COLORS } from '@/lib/constants/color_map'
import { parseVariantStockInput } from '@/lib/stock/variant_stock_input'
import { createTshirtsBulkAction } from '@/lib/actions/admin_tshirts_bulk_actions'
import { MAX_BULK_TSHIRTS } from '@/lib/actions/admin_tshirts_bulk_types'
import { clearBulkTshirtDraft, loadBulkTshirtDraft, saveBulkTshirtDraft } from '@/lib/admin/bulk_tshirt_draft_storage'
import BulkTshirtCard, { type DraftTshirtCard } from './BulkTshirtCard'
import BulkGlobalConfigForm, { type BulkGlobalConfig } from './BulkGlobalConfigForm'
import FormAlert from './FormAlert'

type BulkTshirtFormProps = {
  categories: Category[]
  genders: Gender[]
  tags: Tag[]
  tagCategoryIds: Record<string, string[]>
  availablePromotions: Promotion[]
  returnTo: string
}

// Mismo default que createTshirtAction inserta automáticamente para una
// camiseta creada por el CRUD individual (KNOWN_COLORS × SIZE_ORDER) — acá
// se ofrece como punto de partida editable en "Configuración para todas las
// camisetas" en vez de aplicarse a ciegas, porque en Carga Masiva sí importa
// poder ajustarlo antes de crear el lote completo.
function defaultVariants() {
  return KNOWN_COLORS.flatMap((color) => SIZE_ORDER.map((size) => ({ color, size, stock: '' })))
}

function emptyConfig(): BulkGlobalConfig {
  return {
    price: '',
    categoryIds: [],
    genderIds: [],
    tagIds: [],
    variants: defaultVariants(),
    promotionId: null,
    isVisible: true,
    madeToOrder: false,
  }
}

// Orquestador de "Carga Masiva de Camisetas": sube hasta MAX_BULK_TSHIRTS
// imágenes principales (cada una genera una tarjeta/camiseta), permite
// editar nombre/imágenes por tarjeta y descripción (opcional) (BulkTshirtCard)
// y reúne el resto de los campos en una única "Configuración para todas las
// camisetas" (BulkGlobalConfigForm, sin cambios) que reutiliza los mismos
// componentes/validaciones que el CRUD individual. Cada tarjeta puede además
// sobrescribir precio/variantes/promoción/categoría/género/etiquetas solo
// para sí misma (ver DraftTshirtOverrides en BulkTshirtCard.tsx) — al
// guardar, se resuelve acá mismo (override de la tarjeta si existe, si no el
// valor global) antes de llamar a createTshirtsBulkAction, que ya recibe
// cada camiseta con sus campos definitivos. El CRUD individual (TshirtForm)
// sigue existiendo sin cambios y sigue siendo el único lugar donde editar un
// campo puntual después de creada.
export default function BulkTshirtForm({
  categories,
  genders,
  tags,
  tagCategoryIds,
  availablePromotions,
  returnTo,
}: BulkTshirtFormProps) {
  const router = useRouter()
  const { showToast } = useToast()
  const inputRef = useRef<HTMLInputElement>(null)

  const [cards, setCards] = useState<DraftTshirtCard[]>([])
  const [uploadingCount, setUploadingCount] = useState(0)
  const [config, setConfig] = useState<BulkGlobalConfig>(emptyConfig)
  const [state, setState] = useState<{ error?: string; success?: string }>({})
  const [isPending, startTransition] = useTransition()

  // Restaura el progreso guardado (si lo hay) al montar — el admin puede
  // haber recargado la página a mitad de la carga masiva. Las imágenes ya
  // están subidas a Storage en ese punto, así que restaurar `cards` solo
  // implica volver a apuntar a esas mismas urls.
  useEffect(() => {
    const draft = loadBulkTshirtDraft()
    if (!draft) return
    /* eslint-disable react-hooks/set-state-in-effect -- hidratación única de
       un borrador externo (localStorage) al montar, no una sincronización
       derivada de props/estado. */
    setCards(draft.cards)
    // Merge sobre la forma vigente: un borrador guardado antes de agregar
    // `isVisible`/`madeToOrder` no los trae.
    setConfig({ ...emptyConfig(), ...draft.config })
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [])

  // Persiste el progreso en cada cambio, con un pequeño debounce (via
  // cleanup de useEffect) para no escribir en localStorage en cada tecla.
  useEffect(() => {
    const timer = setTimeout(() => saveBulkTshirtDraft({ cards, config }), 400)
    return () => clearTimeout(timer)
  }, [cards, config])

  async function handleMainFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (files.length === 0) return

    setState({})

    const remaining = MAX_BULK_TSHIRTS - cards.length
    if (files.length > remaining) {
      setState({
        error:
          cards.length === 0
            ? `Puedes importar un máximo de ${MAX_BULK_TSHIRTS} camisetas por operación. Seleccionaste ${files.length}.`
            : `Ya tienes ${cards.length} camisetas en el lote; solo puedes agregar ${remaining} más (máximo ${MAX_BULK_TSHIRTS}).`,
      })
      return
    }

    setUploadingCount((n) => n + files.length)
    const supabase = createClient()
    const newCards: DraftTshirtCard[] = []

    for (const file of files) {
      const tshirtId = crypto.randomUUID()
      try {
        const { url } = await uploadTshirtImage(supabase, tshirtId, file)
        newCards.push({
          tshirtId,
          images: [{ tempId: crypto.randomUUID(), url }],
          name: '',
          description: '',
          overrides: {},
        })
      } catch (err) {
        setState({ error: err instanceof AppError ? err.message : 'No se pudo subir una de las imágenes' })
      }
    }

    setUploadingCount((n) => n - files.length)
    if (newCards.length > 0) setCards((prev) => [...prev, ...newCards])
  }

  function handleCardChange(next: DraftTshirtCard) {
    setCards((prev) => prev.map((card) => (card.tshirtId === next.tshirtId ? next : card)))
  }

  function handleRemoveCard(tshirtId: string) {
    setCards((prev) => prev.filter((card) => card.tshirtId !== tshirtId))
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setState({})

    if (cards.length === 0) return setState({ error: 'Sube al menos una imagen principal para comenzar' })
    if (cards.length > MAX_BULK_TSHIRTS) {
      return setState({ error: `No puedes importar más de ${MAX_BULK_TSHIRTS} camisetas por operación` })
    }
    if (uploadingCount > 0) return setState({ error: 'Espera a que terminen de subirse las imágenes' })

    // Reglas de obligatoriedad: NO cambian (precio, categoría, género y al
    // menos una variante siguen siendo obligatorios por camiseta), pero de
    // dónde puede venir el valor sí — "Configuración para todas las
    // camisetas" es solo un FALLBACK: se exige que exista un valor
    // FINAL por camiseta (override individual si lo tiene, si no la config
    // global), nunca la config global de forma incondicional. Así, si TODAS
    // las camisetas ya traen su propio override, la config global puede
    // quedar vacía sin bloquear el envío; si al menos una camiseta depende
    // de un campo global vacío, el error aparece señalando esa camiseta.
    for (const [index, card] of cards.entries()) {
      if (!card.name.trim()) return setState({ error: `Camiseta ${index + 1}: el nombre es requerido` })
      if (!card.images[0]) return setState({ error: `Camiseta ${index + 1}: la imagen principal es requerida` })
      if (!card.images[1]) return setState({ error: `Camiseta ${index + 1}: la imagen secundaria es requerida` })

      const hasPriceOverride = card.overrides.price !== undefined
      if (hasPriceOverride) {
        const overridePrice = Number(card.overrides.price)
        if (!card.overrides.price || Number.isNaN(overridePrice) || overridePrice <= 0) {
          return setState({ error: `Camiseta ${index + 1}: el precio individual debe ser un número mayor a 0` })
        }
      } else {
        const fallbackPrice = Number(config.price)
        if (!config.price || Number.isNaN(fallbackPrice) || fallbackPrice <= 0) {
          return setState({
            error: `Camiseta ${index + 1}: falta el precio (asígnalo individualmente o en la configuración global)`,
          })
        }
      }

      const hasVariantsOverride = card.overrides.variants !== undefined
      // Inventario obligatorio por variante — se valida sobre el set ya
      // resuelto (override individual si lo tiene, si no la config global),
      // que es exactamente el que se enviará a createTshirtsBulkAction.
      const resolvedVariants = card.overrides.variants ?? config.variants
      if (resolvedVariants.length === 0) {
        return setState({
          error: hasVariantsOverride
            ? `Camiseta ${index + 1}: selecciona al menos una variante individual`
            : `Camiseta ${index + 1}: falta al menos una variante (asígnala individualmente o en la configuración global)`,
        })
      }
      for (const variant of resolvedVariants) {
        if (parseVariantStockInput(variant.stock) === null) {
          return setState({
            error: `Camiseta ${index + 1}: inventario inválido en ${variant.color} ${variant.size}`,
          })
        }
      }

      const hasCategoryOverride = card.overrides.categoryIds !== undefined
      const resolvedCategoryIds = card.overrides.categoryIds ?? config.categoryIds
      if (resolvedCategoryIds.length === 0) {
        return setState({
          error: hasCategoryOverride
            ? `Camiseta ${index + 1}: selecciona una colección individual`
            : `Camiseta ${index + 1}: falta la colección (asígnala individualmente o en la configuración global)`,
        })
      }

      const hasGenderOverride = card.overrides.genderIds !== undefined
      const resolvedGenderIds = card.overrides.genderIds ?? config.genderIds
      if (resolvedGenderIds.length === 0) {
        return setState({
          error: hasGenderOverride
            ? `Camiseta ${index + 1}: selecciona un género individual`
            : `Camiseta ${index + 1}: falta el género (asígnalo individualmente o en la configuración global)`,
        })
      }
    }

    startTransition(async () => {
      const result = await createTshirtsBulkAction({
        items: cards.map((card) => ({
          tshirtId: card.tshirtId,
          name: card.name.trim(),
          description: card.description.trim(),
          images: card.images.map((image) => image.url),
          price: card.overrides.price !== undefined ? Number(card.overrides.price) : Number(config.price),
          categoryIds: card.overrides.categoryIds ?? config.categoryIds,
          genderIds: card.overrides.genderIds ?? config.genderIds,
          tagIds: card.overrides.tagIds ?? config.tagIds,
          variants: card.overrides.variants ?? config.variants,
          promotionId: card.overrides.promotionId !== undefined ? card.overrides.promotionId : config.promotionId,
          isVisible: config.isVisible,
          madeToOrder: config.madeToOrder,
        })),
      })

      if (result.error) return setState({ error: result.error })

      clearBulkTshirtDraft()
      showToast(result.success ?? 'Camisetas creadas')
      router.push(returnTo || '/admin/camisetas')
    })
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-8 pb-4">
      <FormAlert error={state.error} success={state.success} />

      <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-6">
        <div className="flex items-center justify-between mb-2">
          <h2 className="font-semibold">Imágenes principales</h2>
          <span className="text-xs text-gray-400 dark:text-gray-500">
            {cards.length}/{MAX_BULK_TSHIRTS}
          </span>
        </div>
        <p className="text-xs text-gray-400 dark:text-gray-500 mb-4">
          Cada imagen que subas acá se convierte en una camiseta nueva. Máximo {MAX_BULK_TSHIRTS} por operación.
        </p>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={cards.length >= MAX_BULK_TSHIRTS || uploadingCount > 0}
          className="flex items-center gap-2 border-2 border-dashed border-gray-300 dark:border-gray-700 rounded-xl px-6 py-4 text-sm text-gray-500 dark:text-gray-400 hover:border-black dark:hover:border-gray-100 hover:text-black dark:hover:text-gray-100 transition disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Upload size={18} />
          {uploadingCount > 0
            ? `Subiendo ${uploadingCount}...`
            : cards.length === 0
              ? 'Subir imágenes principales'
              : 'Agregar más imágenes'}
        </button>
        <input ref={inputRef} type="file" accept="image/*" multiple onChange={handleMainFiles} className="hidden" />
      </div>

      {cards.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {cards.map((card, index) => (
            <BulkTshirtCard
              key={card.tshirtId}
              index={index}
              card={card}
              categories={categories}
              genders={genders}
              tags={tags}
              tagCategoryIds={tagCategoryIds}
              availablePromotions={availablePromotions}
              globalConfig={config}
              onChange={handleCardChange}
              onRemove={() => handleRemoveCard(card.tshirtId)}
            />
          ))}
        </div>
      )}

      <BulkGlobalConfigForm
        categories={categories}
        genders={genders}
        tags={tags}
        tagCategoryIds={tagCategoryIds}
        availablePromotions={availablePromotions}
        value={config}
        onChange={setConfig}
      />

      <button
        type="submit"
        disabled={isPending || uploadingCount > 0 || cards.length === 0}
        className="w-full bg-black text-white py-3 rounded-lg hover:bg-gray-800 transition disabled:opacity-50 text-sm font-medium"
      >
        {isPending
          ? 'Creando camisetas...'
          : cards.length > 0
            ? `Crear ${cards.length} camiseta${cards.length === 1 ? '' : 's'}`
            : 'Crear camisetas'}
      </button>
    </form>
  )
}
