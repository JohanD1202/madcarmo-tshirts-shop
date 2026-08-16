'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Upload } from 'lucide-react'
import type { Gender } from '@/types/database'
import { createClient } from '@/lib/supabase/client'
import { uploadCapImage } from '@/lib/storage/cap_images_client'
import { AppError } from '@/lib/errors/app_error'
import { useToast } from '@/contexts/ToastContext'
import ChipMultiSelect from '@/components/ui/ChipMultiSelect'
import { createCapsBulkAction } from '@/lib/actions/admin_caps_bulk_actions'
import { MAX_BULK_CAPS } from '@/lib/actions/admin_caps_bulk_types'
import { clearBulkCapDraft, loadBulkCapDraft, saveBulkCapDraft } from '@/lib/admin/bulk_cap_draft_storage'
import BulkCapCard, { type DraftCapCard } from './BulkCapCard'
import FormAlert from './FormAlert'

type BulkCapFormProps = {
  genders: Gender[]
  returnTo: string
}

function emptyCard(capId: string, images: DraftCapCard['images'], applyFrom?: { price: string; genderId: string }): DraftCapCard {
  return {
    capId,
    images,
    name: '',
    description: '',
    price: applyFrom?.price ?? '',
    genderId: applyFrom?.genderId ?? '',
  }
}

// Orquestador de "Carga Masiva de Gorras": sube hasta MAX_BULK_CAPS
// imágenes principales (cada una genera una tarjeta/gorra), y cada tarjeta
// edita directamente su propio nombre/descripción/precio/género/imágenes
// (BulkCapCard) — a diferencia de BulkTshirtForm, SIN "Configuración para
// todas" con override por tarjeta: Gorras solo tiene 2 campos variables
// (precio, género), así que en vez de esa indirección se ofrece un atajo de
// una sola vez ("Aplicar a todas") que copia el precio/género elegidos acá
// arriba a cada tarjeta ya creada — después cada una sigue siendo
// libremente editable. El CRUD individual (CapForm) sigue siendo el único
// lugar para editar un campo puntual después de creada.
export default function BulkCapForm({ genders, returnTo }: BulkCapFormProps) {
  const router = useRouter()
  const { showToast } = useToast()
  const inputRef = useRef<HTMLInputElement>(null)

  const [cards, setCards] = useState<DraftCapCard[]>([])
  const [uploadingCount, setUploadingCount] = useState(0)
  const [applyPrice, setApplyPrice] = useState('')
  const [applyGenderIds, setApplyGenderIds] = useState<string[]>([])
  const [state, setState] = useState<{ error?: string; success?: string }>({})
  const [isPending, startTransition] = useTransition()

  useEffect(() => {
    const draft = loadBulkCapDraft()
    if (!draft) return
    /* eslint-disable react-hooks/set-state-in-effect -- hidratación única de
       un borrador externo (localStorage) al montar, no una sincronización
       derivada de props/estado. */
    setCards(draft.cards)
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => saveBulkCapDraft({ cards }), 400)
    return () => clearTimeout(timer)
  }, [cards])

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
        newCards.push(
          emptyCard(capId, [{ tempId: crypto.randomUUID(), url }], {
            price: applyPrice,
            genderId: applyGenderIds[0] ?? '',
          })
        )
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

  function handleApplyToAll() {
    const genderId = applyGenderIds[0] ?? ''
    setCards((prev) => prev.map((card) => ({ ...card, price: applyPrice || card.price, genderId: genderId || card.genderId })))
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setState({})

    if (cards.length === 0) return setState({ error: 'Sube al menos una imagen principal para comenzar' })
    if (cards.length > MAX_BULK_CAPS) {
      return setState({ error: `No puedes importar más de ${MAX_BULK_CAPS} gorras por operación` })
    }
    if (uploadingCount > 0) return setState({ error: 'Espera a que terminen de subirse las imágenes' })

    for (const [index, card] of cards.entries()) {
      if (!card.name.trim()) return setState({ error: `Gorra ${index + 1}: el nombre es requerido` })
      if (!card.images[0]) return setState({ error: `Gorra ${index + 1}: la imagen principal es requerida` })
      const priceNumber = Number(card.price)
      if (!card.price || Number.isNaN(priceNumber) || priceNumber <= 0) {
        return setState({ error: `Gorra ${index + 1}: el precio debe ser un número mayor a 0` })
      }
      if (!card.genderId) return setState({ error: `Gorra ${index + 1}: selecciona un género` })
    }

    startTransition(async () => {
      const result = await createCapsBulkAction({
        items: cards.map((card) => ({
          capId: card.capId,
          name: card.name.trim(),
          description: card.description.trim(),
          images: card.images.map((image) => image.url),
          price: Number(card.price),
          genderId: card.genderId,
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
      <FormAlert error={state.error} success={state.success} />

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

      <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-6">
        <h2 className="font-semibold mb-1">Aplicar a todas</h2>
        <p className="text-xs text-gray-400 dark:text-gray-500 mb-4">
          Precio y género que se usarán para las nuevas imágenes que subas, y que también puedes aplicar de una vez a
          las tarjetas ya creadas. Cada tarjeta sigue siendo editable individualmente después.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
          <div>
            <label className="block text-xs font-medium mb-1">Precio (COP)</label>
            <input
              type="number"
              value={applyPrice}
              onChange={(e) => setApplyPrice(e.target.value)}
              onWheel={(e) => e.currentTarget.blur()}
              placeholder="Ej: 79900"
              className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-black text-sm [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Género</label>
            <ChipMultiSelect
              options={genders.map((gender) => ({ id: gender.id, label: gender.name }))}
              selectedIds={applyGenderIds}
              onChange={setApplyGenderIds}
              singleSelect
            />
          </div>
        </div>
        {cards.length > 0 && (
          <button
            type="button"
            onClick={handleApplyToAll}
            disabled={!applyPrice && applyGenderIds.length === 0}
            className="mt-4 text-sm border dark:border-gray-700 rounded-lg px-4 py-2 hover:border-black dark:hover:border-gray-300 transition disabled:opacity-50"
          >
            Aplicar a las {cards.length} tarjetas actuales
          </button>
        )}
      </div>

      {cards.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {cards.map((card, index) => (
            <BulkCapCard
              key={card.capId}
              index={index}
              card={card}
              genders={genders}
              onChange={handleCardChange}
              onRemove={() => handleRemoveCard(card.capId)}
            />
          ))}
        </div>
      )}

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
