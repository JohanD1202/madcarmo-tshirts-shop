'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Upload } from 'lucide-react'
import type { Category, Gender, Tag } from '@/types/database'
import { createClient } from '@/lib/supabase/client'
import { uploadCapImage } from '@/lib/storage/cap_images_client'
import { AppError } from '@/lib/errors/app_error'
import { useToast } from '@/contexts/ToastContext'
import { createCapsBulkAction } from '@/lib/actions/admin_caps_bulk_actions'
import { MAX_BULK_CAPS } from '@/lib/actions/admin_caps_bulk_types'
import { parseVariantStockInput } from '@/lib/stock/variant_stock_input'
import { clearBulkCapDraft, loadBulkCapDraft, saveBulkCapDraft } from '@/lib/admin/bulk_cap_draft_storage'
import BulkCapCard, { type DraftCapCard } from './BulkCapCard'
import BulkCapGlobalConfigForm, { type BulkCapGlobalConfig } from './BulkCapGlobalConfigForm'
import FormAlert from './FormAlert'

type BulkCapFormProps = {
  categories: Category[]
  genders: Gender[]
  tags: Tag[]
  tagCategoryIds: Record<string, string[]>
  returnTo: string
}

function emptyConfig(): BulkCapGlobalConfig {
  return { price: '', stock: '', genderIds: [], color: '', colorHex: '', categoryIds: [], tagIds: [], isVisible: true, madeToOrder: false }
}

// Orquestador de "Carga Masiva de Gorras": sube hasta MAX_BULK_CAPS
// imágenes principales (cada una genera una tarjeta/gorra), permite editar
// nombre/imágenes por tarjeta y descripción (opcional) (BulkCapCard) y reúne
// el resto de los campos en una única "Configuración para todas las gorras"
// (BulkCapGlobalConfigForm) que reutiliza los mismos componentes/
// validaciones que el CRUD individual (CapForm). Cada tarjeta puede además
// sobrescribir precio/género/color/colección/etiquetas solo para sí misma
// (ver DraftCapOverrides en CapFieldOverridesPanel.tsx) — al guardar, se
// resuelve acá mismo (override de la tarjeta si existe, si no el valor
// global) antes de llamar a createCapsBulkAction, que ya recibe cada gorra
// con sus campos definitivos. Mismo patrón que BulkTshirtForm — ya NO hay
// botón "Aplicar a todas": cambiar la configuración global se refleja de
// inmediato en cualquier tarjeta sin override propio, sin ningún clic
// adicional. El CRUD individual (CapForm) sigue existiendo sin cambios.
export default function BulkCapForm({ categories, genders, tags, tagCategoryIds, returnTo }: BulkCapFormProps) {
  const router = useRouter()
  const { showToast } = useToast()
  const inputRef = useRef<HTMLInputElement>(null)

  const [cards, setCards] = useState<DraftCapCard[]>([])
  const [uploadingCount, setUploadingCount] = useState(0)
  const [config, setConfig] = useState<BulkCapGlobalConfig>(emptyConfig)
  const [state, setState] = useState<{ error?: string; success?: string }>({})
  const [isPending, startTransition] = useTransition()

  useEffect(() => {
    const draft = loadBulkCapDraft()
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

  useEffect(() => {
    const timer = setTimeout(() => saveBulkCapDraft({ cards, config }), 400)
    return () => clearTimeout(timer)
  }, [cards, config])

  async function handleMainFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (files.length === 0) return

    setState({})

    const remaining = MAX_BULK_CAPS - cards.length
    if (files.length > remaining) {
      setState({
        error:
          cards.length === 0
            ? `Puedes importar un máximo de ${MAX_BULK_CAPS} gorras por operación. Seleccionaste ${files.length}.`
            : `Ya tienes ${cards.length} gorras en el lote; solo puedes agregar ${remaining} más (máximo ${MAX_BULK_CAPS}).`,
      })
      return
    }

    setUploadingCount((n) => n + files.length)
    const supabase = createClient()
    const newCards: DraftCapCard[] = []

    for (const file of files) {
      const capId = crypto.randomUUID()
      try {
        const { url } = await uploadCapImage(supabase, capId, file)
        newCards.push({
          capId,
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

  function handleCardChange(next: DraftCapCard) {
    setCards((prev) => prev.map((card) => (card.capId === next.capId ? next : card)))
  }

  function handleRemoveCard(capId: string) {
    setCards((prev) => prev.filter((card) => card.capId !== capId))
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setState({})

    if (cards.length === 0) return setState({ error: 'Sube al menos una imagen principal para comenzar' })
    if (cards.length > MAX_BULK_CAPS) {
      return setState({ error: `No puedes importar más de ${MAX_BULK_CAPS} gorras por operación` })
    }
    if (uploadingCount > 0) return setState({ error: 'Espera a que terminen de subirse las imágenes' })

    // Reglas de obligatoriedad: NO cambian (precio, género, color, colección
    // e inventario siguen siendo obligatorios por gorra), pero de dónde
    // puede venir el valor sí — "Configuración para todas las gorras" es
    // solo un FALLBACK: se exige que exista un valor FINAL por gorra
    // (override individual si lo tiene, si no la config global), nunca la
    // config global de forma incondicional. Así, si TODAS las gorras ya
    // traen su propio override, la config global puede quedar vacía sin
    // bloquear el envío; si al menos una gorra depende de un campo global
    // vacío, el error aparece señalando esa gorra.
    for (const [index, card] of cards.entries()) {
      if (!card.name.trim()) return setState({ error: `Gorra ${index + 1}: el nombre es requerido` })
      if (!card.images[0]) return setState({ error: `Gorra ${index + 1}: la imagen principal es requerida` })
      if (!card.images[1]) return setState({ error: `Gorra ${index + 1}: la imagen secundaria es requerida` })

      const hasPriceOverride = card.overrides.price !== undefined
      if (hasPriceOverride) {
        const overridePrice = Number(card.overrides.price)
        if (!card.overrides.price || Number.isNaN(overridePrice) || overridePrice <= 0) {
          return setState({ error: `Gorra ${index + 1}: el precio individual debe ser un número mayor a 0` })
        }
      } else {
        const fallbackPrice = Number(config.price)
        if (!config.price || Number.isNaN(fallbackPrice) || fallbackPrice <= 0) {
          return setState({
            error: `Gorra ${index + 1}: falta el precio (asígnalo individualmente o en la configuración global)`,
          })
        }
      }

      const hasDetailsOverride = card.overrides.categoryIds !== undefined
      const resolvedGenderIds = card.overrides.genderIds ?? config.genderIds
      const resolvedColor = card.overrides.color ?? config.color
      const resolvedColorHex = card.overrides.colorHex ?? config.colorHex
      const resolvedCategoryIds = card.overrides.categoryIds ?? config.categoryIds

      if (resolvedGenderIds.length === 0) {
        return setState({
          error: hasDetailsOverride
            ? `Gorra ${index + 1}: selecciona un género individual`
            : `Gorra ${index + 1}: falta el género (asígnalo individualmente o en la configuración global)`,
        })
      }
      if (!resolvedColorHex || !resolvedColor.trim()) {
        return setState({
          error: hasDetailsOverride
            ? `Gorra ${index + 1}: selecciona un color individual`
            : `Gorra ${index + 1}: falta el color (asígnalo individualmente o en la configuración global)`,
        })
      }
      if (resolvedCategoryIds.length === 0) {
        return setState({
          error: hasDetailsOverride
            ? `Gorra ${index + 1}: selecciona una colección individual`
            : `Gorra ${index + 1}: falta la colección (asígnala individualmente o en la configuración global)`,
        })
      }

      // Inventario obligatorio — validado sobre el valor ya resuelto
      // (override individual si lo tiene, si no la config global), que es
      // exactamente el que se enviará a createCapsBulkAction.
      const resolvedStock = card.overrides.stock ?? config.stock
      if (parseVariantStockInput(resolvedStock) === null) {
        return setState({
          error:
            card.overrides.stock !== undefined
              ? `Gorra ${index + 1}: inventario individual inválido`
              : `Gorra ${index + 1}: falta un inventario válido (asígnalo individualmente o en la configuración global)`,
        })
      }
    }

    startTransition(async () => {
      const result = await createCapsBulkAction({
        items: cards.map((card) => ({
          capId: card.capId,
          name: card.name.trim(),
          description: card.description.trim(),
          images: card.images.map((image) => image.url),
          price: card.overrides.price !== undefined ? Number(card.overrides.price) : Number(config.price),
          stock: card.overrides.stock ?? config.stock,
          genderId: (card.overrides.genderIds ?? config.genderIds)[0] ?? '',
          color: card.overrides.color ?? config.color,
          colorHex: card.overrides.colorHex ?? config.colorHex,
          categoryIds: card.overrides.categoryIds ?? config.categoryIds,
          tagIds: card.overrides.tagIds ?? config.tagIds,
          isVisible: config.isVisible,
          madeToOrder: config.madeToOrder,
        })),
      })

      if (result.error) return setState({ error: result.error })

      clearBulkCapDraft()
      showToast(result.success ?? 'Gorras creadas')
      router.push(returnTo || '/admin/gorras')
    })
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-8 pb-4">
      <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-6">
        <div className="flex items-center justify-between mb-2">
          <h2 className="font-semibold">Imágenes principales</h2>
          <span className="text-xs text-gray-400 dark:text-gray-500">
            {cards.length}/{MAX_BULK_CAPS}
          </span>
        </div>
        <p className="text-xs text-gray-400 dark:text-gray-500 mb-4">
          Cada imagen que subas acá se convierte en una gorra nueva. Máximo {MAX_BULK_CAPS} por operación.
        </p>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={cards.length >= MAX_BULK_CAPS || uploadingCount > 0}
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
            <BulkCapCard
              key={card.capId}
              index={index}
              card={card}
              categories={categories}
              genders={genders}
              tags={tags}
              tagCategoryIds={tagCategoryIds}
              globalConfig={config}
              onChange={handleCardChange}
              onRemove={() => handleRemoveCard(card.capId)}
            />
          ))}
        </div>
      )}

      <BulkCapGlobalConfigForm
        categories={categories}
        genders={genders}
        tags={tags}
        tagCategoryIds={tagCategoryIds}
        value={config}
        onChange={setConfig}
      />

      <FormAlert error={state.error} success={state.success} />

      <button
        type="submit"
        disabled={isPending || uploadingCount > 0 || cards.length === 0}
        className="w-full bg-black text-white py-3 rounded-lg hover:bg-gray-800 transition disabled:opacity-50 text-sm font-medium"
      >
        {isPending
          ? 'Creando gorras...'
          : cards.length > 0
            ? `Crear ${cards.length} gorra${cards.length === 1 ? '' : 's'}`
            : 'Crear gorras'}
      </button>
    </form>
  )
}
