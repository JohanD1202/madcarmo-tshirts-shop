'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import {
  getComboStockDetailAction,
  setTshirtVariantStockAction,
  setCapVariantStockAction,
  type ComboStockDetail,
  type ComboVariantStockItem,
} from '@/lib/actions/admin_stock_actions'
import { formatDraftComboAvailability } from '@/lib/combos/combo_draft_availability'
import { parseVariantStockInput } from '@/lib/stock/variant_stock_input'
import { formatColorName } from '@/lib/utils/format_color_name'
import { useToast } from '@/contexts/ToastContext'
import type { AdminStockProductRow, AdminVariantStockRow } from '@/types/database'
import TshirtReferenceBadge from '@/components/ui/TshirtReferenceBadge'
import Modal from './Modal'
import ConfirmDialog from './ConfirmDialog'
import VariantStockInput, { STOCK_FIELD_LABEL_CLASS, STOCK_FIELD_INPUT_CLASS } from './VariantStockInput'

type ComboStockModalProps = {
  open: boolean
  row: AdminStockProductRow | null
  onClose: () => void
}

// Mismo estilo "campo informativo, no editable" que ya usa "Combos
// Armables" en ComboForm.tsx (fondo grisáceo, cursor-not-allowed) — se
// reutiliza acá para el row inferior "Total Camisetas/Total Gorras/Total
// Armables".
function formatRawAvailability(value: number | null): string {
  return value === null ? 'Sin límite (ningún componente gestionado todavía)' : String(value)
}

type PendingChange = {
  variantId: string
  productType: 'tshirt' | 'cap'
  itemName: string
  color: string
  size: string
  from: string
  newValue: number
}

// Color + nombre de una camiseta o gorra incluida (mismo círculo relleno
// que ya usan BulkVariantsPicker/VariantStockGrid para identificar un
// color) — puramente informativo, el color de un ítem del Combo no se edita
// desde acá.
function ComboItemColorBadge({ color, colorHex }: { color: string | null; colorHex: string }) {
  if (!color) return null

  return (
    <div className="flex items-center gap-2">
      <span className="w-4 h-4 rounded-full border dark:border-gray-600 shrink-0" style={{ backgroundColor: colorHex }} />
      <span className="text-sm text-gray-600 dark:text-gray-400">{formatColorName(color)}</span>
    </div>
  )
}

// Una camiseta o gorra incluida en el Combo: nombre + referencia (para que
// quede claro a cuál pertenece cada inventario, ver tarea "Componentes del
// combo"), su color fijo, y un VariantStockInput (el mismo input/validación
// reutilizado de ProductStockAdjustModal) por cada talla real de esa
// combinación color+talla. Una gorra siempre tiene una única variante
// ('U', ver `item.variants`), así que en la práctica renderiza un solo
// input — sin distinguir casos especiales acá, es la misma pieza.
function ComboComponentCard({
  item,
  draft,
  onChange,
}: {
  item: ComboVariantStockItem
  draft: Record<string, string>
  onChange: (variantId: string, value: string) => void
}) {
  return (
    <div className="bg-gray-50 dark:bg-gray-800 rounded-xl p-4 flex flex-col gap-3">
      <div>
        <p className="text-sm font-medium">{item.name}</p>
        <TshirtReferenceBadge reference={item.reference} size="sm" className="mt-0.5" />
      </div>

      <ComboItemColorBadge color={item.color} colorHex={item.colorHex} />

      {item.variants.length === 0 ? (
        <p className="text-xs text-gray-400 dark:text-gray-500">Sin inventario configurado para este color/talla todavía.</p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {item.variants.map((variant) => (
            <VariantStockInput
              key={variant.variant_id}
              label={`Talla ${variant.size}`}
              value={draft[variant.variant_id] ?? ''}
              placeholder={variant.is_managed ? String(variant.on_hand) : '0'}
              onChange={(value) => onChange(variant.variant_id, value)}
            />
          ))}
        </div>
      )}
    </div>
  )
}

// Cuerpo separado y montado con key={comboId} (mismo patrón que ya usaba
// StockMovementsDrawer.tsx / ProductStockAdjustModalContent): así cada
// combo distinto arranca con `detail === null` (estado "cargando") desde su
// propio useState inicial en vez de necesitar un setState síncrono dentro
// del efecto (evita react-hooks/set-state-in-effect) — el efecto solo llama
// setState dentro del callback async .then(), nunca de forma síncrona en su
// cuerpo.
function ComboStockModalContent({ row, onClose }: { row: AdminStockProductRow; onClose: () => void }) {
  const router = useRouter()
  const { showToast } = useToast()

  const [detail, setDetail] = useState<ComboStockDetail | null>(null)
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [note, setNote] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [isPending, startTransition] = useTransition()

  useEffect(() => {
    let cancelled = false

    getComboStockDetailAction(row.product_id).then((result) => {
      if (cancelled) return

      if (result.error) {
        showToast(result.error, 'error')
        onClose()
        return
      }

      const data = result.data
      if (!data) return

      setDetail(data)
      const allVariants: AdminVariantStockRow[] = [...data.tshirts.flatMap((item) => item.variants), ...data.caps.flatMap((item) => item.variants)]
      setDraft(Object.fromEntries(allVariants.map((v) => [v.variant_id, v.is_managed ? String(v.on_hand) : ''])))
    })

    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- showToast/onClose son estables entre renders relevantes; el remount por key ya cubre el cambio de combo.
  }, [row.product_id])

  const pendingChanges = useMemo<PendingChange[]>(() => {
    if (!detail) return []

    const changes: PendingChange[] = []
    const collect = (items: ComboVariantStockItem[], productType: 'tshirt' | 'cap') => {
      for (const item of items) {
        for (const variant of item.variants) {
          const raw = (draft[variant.variant_id] ?? '').trim()
          if (raw === '') continue
          const parsed = parseVariantStockInput(raw)
          if (parsed === null) continue
          const current = variant.is_managed ? (variant.on_hand ?? 0) : null
          if (current === parsed) continue
          changes.push({
            variantId: variant.variant_id,
            productType,
            itemName: item.name,
            color: variant.color,
            size: variant.size,
            from: variant.is_managed ? String(variant.on_hand ?? 0) : 'Sin gestionar',
            newValue: parsed,
          })
        }
      }
    }

    collect(detail.tshirts, 'tshirt')
    collect(detail.caps, 'cap')
    return changes
  }, [detail, draft])

  const hasInvalidEntries = useMemo(() => {
    if (!detail) return false
    const allVariants = [...detail.tshirts.flatMap((item) => item.variants), ...detail.caps.flatMap((item) => item.variants)]
    return allVariants.some((v) => {
      const raw = (draft[v.variant_id] ?? '').trim()
      return raw !== '' && parseVariantStockInput(raw) === null
    })
  }, [detail, draft])

  function resetAndClose() {
    setDraft({})
    setNote('')
    setConfirming(false)
    onClose()
  }

  function handleFieldChange(variantId: string, value: string) {
    setDraft((prev) => ({ ...prev, [variantId]: value }))
  }

  function submit() {
    startTransition(async () => {
      const results = await Promise.all(
        pendingChanges.map((change) =>
          (change.productType === 'cap' ? setCapVariantStockAction : setTshirtVariantStockAction)(change.variantId, change.newValue, note)
        )
      )
      const failedCount = results.filter((result) => result.error).length

      if (failedCount === results.length && results.length > 0) {
        showToast(results[0]?.error ?? 'Ocurrió un error al actualizar el inventario', 'error')
        return
      }

      showToast(
        failedCount > 0 ? `Se actualizaron ${results.length - failedCount} de ${results.length} variantes` : 'Stock actualizado',
        failedCount > 0 ? 'error' : 'success'
      )
      resetAndClose()
      router.refresh()
    })
  }

  const loading = detail === null

  return (
    <>
      <Modal
        open={!confirming}
        title="Actualizar Stock"
        size="lg"
        onClose={resetAndClose}
        footer={
          <>
            <button
              type="button"
              onClick={resetAndClose}
              disabled={isPending}
              className="px-4 py-2 rounded-lg text-sm border dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 transition disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => setConfirming(true)}
              disabled={loading || isPending || pendingChanges.length === 0 || hasInvalidEntries}
              className="px-4 py-2 rounded-lg text-sm text-white bg-black hover:bg-gray-800 transition disabled:opacity-50 flex items-center gap-2"
            >
              {isPending && <Loader2 size={14} className="animate-spin" />}
              Actualizar
            </button>
          </>
        }
      >
        <div className="flex flex-col gap-5">
          <div>
            <p className="text-sm font-medium">{row.product_name}</p>
            <TshirtReferenceBadge reference={row.product_reference} size="sm" className="mt-0.5" />
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-10 text-gray-400 dark:text-gray-500">
              <Loader2 size={20} className="animate-spin" />
            </div>
          ) : (
            <>
              {detail.tshirts.length > 0 && (
                <div>
                  <h3 className="text-sm font-semibold mb-3">Camisetas</h3>
                  <div className="flex flex-col gap-3">
                    {detail.tshirts.map((item) => (
                      <ComboComponentCard key={item.itemId} item={item} draft={draft} onChange={handleFieldChange} />
                    ))}
                  </div>
                </div>
              )}

              {detail.caps.length > 0 && (
                <div>
                  <h3 className="text-sm font-semibold mb-3">Gorras</h3>
                  <div className="flex flex-col gap-3">
                    {detail.caps.map((item) => (
                      <ComboComponentCard key={item.itemId} item={item} draft={draft} onChange={handleFieldChange} />
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-3 gap-3 text-center bg-gray-100 dark:bg-gray-800 rounded-lg p-3">
                <div>
                  <p className="text-xs text-gray-400 dark:text-gray-500">Total Camisetas</p>
                  <p className="text-sm font-semibold">{formatRawAvailability(detail.tshirtsAvailable)}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-400 dark:text-gray-500">Total Gorras</p>
                  <p className="text-sm font-semibold">{formatRawAvailability(detail.capsAvailable)}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-400 dark:text-gray-500">Total Armables</p>
                  <p className="text-sm font-semibold">{formatDraftComboAvailability(detail.armable)}</p>
                </div>
              </div>

              <div>
                <label className={STOCK_FIELD_LABEL_CLASS} htmlFor="combo-stock-note">
                  Nota (opcional)
                </label>
                <input
                  id="combo-stock-note"
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Ej. Reposición de inventario, conteo físico..."
                  className={STOCK_FIELD_INPUT_CLASS}
                />
              </div>
            </>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={confirming}
        title="¿Actualizar el inventario?"
        confirmLabel="Sí, actualizar"
        pending={isPending}
        onCancel={() => setConfirming(false)}
        onConfirm={submit}
        description={
          <div className="flex flex-col gap-1">
            <p>{row.product_name}</p>
            {pendingChanges.map((change) => (
              <p key={change.variantId}>
                {change.itemName} · {change.color} / {change.size}: {change.from} → <span className="font-medium">{change.newValue}</span>
              </p>
            ))}
          </div>
        }
      />
    </>
  )
}

// Modal "Actualizar Stock" de un Combo en Admin -> Stock (ver
// StockTable.tsx) — a diferencia de la versión anterior (solo informativa),
// ahora muestra y permite editar el inventario real de cada camiseta/gorra
// incluida, reutilizando EXACTAMENTE las mismas Server Actions de escritura
// que ProductStockAdjustModal (setTshirtVariantStockAction/
// setCapVariantStockAction — admin_set_tshirt_variant_stock/
// admin_set_cap_variant_stock, la única fuente de verdad de inventario):
// una modificación desde acá tiene el mismo efecto exacto en toda la
// aplicación (tienda, carrito, checkout, reservas, Stock, combos armables)
// que una modificación desde el modal de una camiseta o gorra suelta — un
// Combo nunca gana un inventario propio, solo un atajo para editar el de
// sus componentes sin salir de su fila en Stock. El row inferior "Total
// Camisetas/Total Gorras/Total Armables" reutiliza el mismo cálculo de
// siempre (ver getComboStockDetailAction) y se recalcula por completo cada
// vez que el modal se vuelve a abrir, así que refleja el inventario recién
// guardado.
export default function ComboStockModal({ open, row, onClose }: ComboStockModalProps) {
  if (!open || !row) return null

  return <ComboStockModalContent key={row.product_id} row={row} onClose={onClose} />
}
