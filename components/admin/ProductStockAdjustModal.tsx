'use client'

import { useEffect, useId, useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronDown, ChevronUp, Loader2 } from 'lucide-react'
import {
  getAdminVariantStockRowsForProductAction,
  getProductInventoryMovementsAction,
  getAssociatedCombosAction,
  setTshirtVariantStockAction,
  setCapVariantStockAction,
} from '@/lib/actions/admin_stock_actions'
import { parseVariantStockInput } from '@/lib/stock/variant_stock_input'
import { buildColorGroups } from '@/lib/utils/tshirt_variant_groups'
import { SIZE_ORDER } from '@/lib/constants/size_order'
import { formatOrderDate, formatOrderTime } from '@/lib/utils/format_date'
import { INVENTORY_MOVEMENT_TYPE_LABELS, INVENTORY_MOVEMENT_TYPE_BADGE_CLASSES } from '@/lib/constants/inventory_movements'
import { useToast } from '@/contexts/ToastContext'
import type { AdminStockProductRow, AdminVariantStockRow, InventoryMovement, StockProductType } from '@/types/database'
import type { AssociatedCombo } from '@/lib/services/combos_service'
import TshirtReferenceBadge from '@/components/ui/TshirtReferenceBadge'
import VariantDisplay from '@/components/ui/VariantDisplay'
import ComboComposition from '@/components/ui/ComboComposition'
import Modal from './Modal'
import ConfirmDialog from './ConfirmDialog'
import VariantStockInput, { STOCK_FIELD_LABEL_CLASS, STOCK_FIELD_INPUT_CLASS } from './VariantStockInput'

type ProductStockAdjustModalProps = {
  open: boolean
  row: AdminStockProductRow | null
  onClose: () => void
}

const FIELD_LABEL_CLASS = STOCK_FIELD_LABEL_CLASS
const FIELD_INPUT_CLASS = STOCK_FIELD_INPUT_CLASS

type PendingChange = { variant: AdminVariantStockRow; newValue: number }

// Solo camisetas/gorras pasan por este modal (ver StockTable.tsx: un
// product_type='combo' abre ComboStockModal en su lugar) — angosta el tipo
// para las Server Actions de variante, que nunca aceptan 'combo'.
function isVariantProductType(type: AdminStockProductRow['product_type']): type is StockProductType {
  return type === 'tshirt' || type === 'cap'
}

// Grilla de variantes agrupadas por color — mismo componente/estilo que ya
// usa BulkVariantsPicker.tsx (círculo relleno + nombre de color, inputs
// "Inventario {talla}" en el mismo orden SIZE_ORDER) para creación/edición
// de camisetas, reutilizado tal cual acá (vía buildColorGroups, la misma
// función de agrupamiento) — a diferencia de ese picker, acá NUNCA se
// agregan/quitan colores o tallas: solo se muestran y editan las variantes
// que YA existen para este producto (ver tarea "Actualizar Stock").
function VariantStockGrid({
  variants,
  sizeOrder,
  draft,
  onChange,
}: {
  variants: AdminVariantStockRow[]
  sizeOrder: readonly string[]
  draft: Record<string, string>
  onChange: (variantId: string, value: string) => void
}) {
  const groups = buildColorGroups(variants)

  return (
    <div className="flex flex-col gap-3">
      {groups.map((group) => (
        <div key={group.name} className="bg-gray-50 dark:bg-gray-800 rounded-xl p-4">
          <div className="flex items-center gap-2 mb-3">
            <span className="w-4 h-4 rounded-full border dark:border-gray-600 shrink-0" style={{ backgroundColor: group.hex }} />
            <span className="text-sm font-medium">{group.name}</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {sizeOrder
              .filter((size) => group.sizes[size])
              .map((size) => {
                const variant = group.sizes[size]!
                return (
                  <VariantStockInput
                    key={size}
                    label={`Inventario ${size}`}
                    value={draft[variant.variant_id] ?? ''}
                    placeholder={variant.is_managed ? String(variant.on_hand) : '0'}
                    onChange={(value) => onChange(variant.variant_id, value)}
                  />
                )
              })}
          </div>
        </div>
      ))}
    </div>
  )
}

// Historial de movimientos de TODAS las variantes de este producto — mismo
// lenguaje visual que usaba StockMovementsDrawer.tsx (eliminado: el
// historial ahora vive dentro de este mismo modal, ver tarea "Actualizar
// Stock" punto "mantener el historial de movimientos dentro del mismo
// modal"), sin el ícono de reloj que mostraba el botón que lo abría aparte.
function MovementsHistory({
  movements,
  variantsById,
}: {
  movements: InventoryMovement[] | null
  variantsById: Map<string, AdminVariantStockRow>
}) {
  if (movements === null) {
    return (
      <div className="flex items-center justify-center py-8 text-gray-400 dark:text-gray-500">
        <Loader2 size={18} className="animate-spin" />
      </div>
    )
  }

  if (movements.length === 0) {
    return <p className="text-sm text-gray-400 dark:text-gray-500 text-center py-6">Sin movimientos registrados todavía</p>
  }

  return (
    <div className="flex flex-col gap-2 max-h-[40vh] overflow-y-auto">
      {movements.map((movement) => {
        const variant = variantsById.get(movement.variant_id)
        return (
          <div key={movement.id} className="border dark:border-gray-800 rounded-lg p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className={`text-xs px-2 py-1 rounded-full whitespace-nowrap ${INVENTORY_MOVEMENT_TYPE_BADGE_CLASSES[movement.movement_type]}`}>
                {INVENTORY_MOVEMENT_TYPE_LABELS[movement.movement_type]}
              </span>
              <span className={`text-sm font-semibold ${movement.quantity_delta < 0 ? 'text-red-600 dark:text-red-400' : 'text-green-700 dark:text-green-400'}`}>
                {movement.quantity_delta > 0 ? '+' : ''}
                {movement.quantity_delta}
              </span>
            </div>
            <VariantDisplay color={variant?.color} size={variant?.size} layout="inline" displaySize="sm" />
            <p className="text-xs text-gray-400 dark:text-gray-500">
              {formatOrderDate(movement.created_at)} · {formatOrderTime(movement.created_at)} ·{' '}
              {movement.created_by ? 'Administrador' : 'Sistema (venta)'}
            </p>
            {movement.note && <p className="text-sm text-gray-700 dark:text-gray-300">{movement.note}</p>}
          </div>
        )
      })}
    </div>
  )
}

// Un Combo asociado, colapsado por defecto — mismo patrón de expandir/
// contraer que ya usa ComboCompositionToggle.tsx (useState propio por
// instancia: al mapear un array de estos, cada elemento tiene su PROPIO
// estado gracias a `key`, así que abrir uno nunca afecta a los demás), y el
// mismo ícono chevron (ChevronDown/ChevronUp de lucide-react). El
// desglose de "qué incluye" reutiliza ComboComposition.tsx TAL CUAL (círculo
// de color + nombre + Talla, mismo componente que ya usa Admin -> Pedidos,
// /rastrear-pedido, el carrito y el checkout) — ningún formato nuevo. Solo
// lectura: no hay ningún input ni botón de guardar acá, `combo.sizes` es
// meramente informativo (la(s) talla(s) que el propio Combo tiene
// configuradas — combo_tshirt_items no guarda una talla por camiseta, ver
// combos_service.ts) y nunca se pasa como `tshirtSize` a ComboComposition
// (eso fijaría "Talla: X" en cada camiseta como si el Combo tuviera una
// única talla elegida, que no es el caso acá — ver mismo criterio que ya
// usa app/combos/[slug]/page.tsx, que tampoco pasa talla por ítem).
//
// El encabezado NO es un único <button> envolviendo todo: TshirtReferenceBadge
// renderiza su propio <button> interno (para copiar la referencia), y HTML
// no permite <button> dentro de <button> (error de hydration). En su lugar,
// el toggle expandir/contraer es un <button> que envuelve solo el nombre +
// chevron (ancho completo, mismo área clickeable que antes salvo la línea
// de la referencia), y TshirtReferenceBadge queda como hermano independiente
// debajo — mismo patrón visual/estructural que ya usa StockTable.tsx (nombre
// arriba, referencia debajo, nunca uno dentro del botón del otro).
function AssociatedComboEntry({ combo }: { combo: AssociatedCombo }) {
  const [isOpen, setIsOpen] = useState(false)
  const contentId = useId()
  const hasTshirts = combo.composition.tshirtItems.length > 0

  return (
    <div className="bg-gray-50 dark:bg-gray-800 rounded-xl overflow-hidden">
      <div className="p-4 hover:bg-gray-100 dark:hover:bg-gray-700/50 transition">
        <button
          type="button"
          onClick={() => setIsOpen((value) => !value)}
          aria-expanded={isOpen}
          aria-controls={contentId}
          className="w-full flex items-center justify-between gap-3 text-left"
        >
          <p className="min-w-0 text-sm font-medium truncate">{combo.name}</p>
          {isOpen ? (
            <ChevronUp size={16} className="shrink-0 text-gray-400 dark:text-gray-500" />
          ) : (
            <ChevronDown size={16} className="shrink-0 text-gray-400 dark:text-gray-500" />
          )}
        </button>
        <TshirtReferenceBadge reference={combo.reference} size="sm" className="mt-0.5" />
      </div>

      {isOpen && (
        <div id={contentId} className="px-4 pb-4">
          {hasTshirts && (
            <p className="text-xs text-gray-500 dark:text-gray-400 mb-2">
              Talla{combo.sizes.length === 1 ? '' : 's'}: {combo.sizes.join(', ')}
            </p>
          )}
          <ComboComposition combo={combo.composition} itemLayout="stacked" />
        </div>
      )}
    </div>
  )
}

// "Combos Asociados" — SOLO informativo (ver requisito): nunca modifica
// stock, reservas, ni la disponibilidad derivada de ningún Combo. Muestra
// cada Combo que incluye este producto (combo_tshirt_items/combo_cap_items,
// ver getCombosAssociatedWithTshirt/getCombosAssociatedWithCap en
// combos_service.ts), independientemente de si el propio producto tiene o
// no inventario gestionado — la sección de arriba (VariantStockGrid) sigue
// siendo la única forma de editar stock real en este modal.
function AssociatedCombosSection({ combos }: { combos: AssociatedCombo[] | null }) {
  if (combos === null) {
    return (
      <div className="flex items-center justify-center py-8 text-gray-400 dark:text-gray-500">
        <Loader2 size={18} className="animate-spin" />
      </div>
    )
  }

  if (combos.length === 0) {
    return <p className="text-sm text-gray-400 dark:text-gray-500 text-center py-6">No pertenece a ningún Combo.</p>
  }

  return (
    <div className="flex flex-col gap-2 max-h-[40vh] overflow-y-auto">
      {combos.map((combo) => (
        <AssociatedComboEntry key={combo.id} combo={combo} />
      ))}
    </div>
  )
}

// Cuerpo separado y montado con key={product_type-product_id} (mismo
// patrón que ya usaba StockMovementsDrawer.tsx): así cada producto distinto
// arranca con `variants`/`movements` en null (estado "cargando") desde su
// propio useState inicial en vez de necesitar un setState síncrono dentro
// del efecto (evita react-hooks/set-state-in-effect) — el efecto solo llama
// setState dentro del callback async .then(), nunca de forma síncrona en su
// cuerpo. Asume `row` siempre presente y de tipo camiseta/gorra (ver guard
// en el componente exportado más abajo).
function ProductStockAdjustModalContent({
  row,
  productType,
  onClose,
}: {
  row: AdminStockProductRow
  productType: StockProductType
  onClose: () => void
}) {
  const router = useRouter()
  const { showToast } = useToast()

  const [variants, setVariants] = useState<AdminVariantStockRow[] | null>(null)
  const [movements, setMovements] = useState<InventoryMovement[] | null>(null)
  const [associatedCombos, setAssociatedCombos] = useState<AssociatedCombo[] | null>(null)
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [note, setNote] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [isPending, startTransition] = useTransition()

  useEffect(() => {
    let cancelled = false

    Promise.all([
      getAdminVariantStockRowsForProductAction(productType, row.product_id),
      getProductInventoryMovementsAction(productType, row.product_id),
      getAssociatedCombosAction(productType, row.product_id),
    ]).then(([variantsResult, movementsResult, associatedCombosResult]) => {
      if (cancelled) return

      if (variantsResult.error) {
        showToast(variantsResult.error, 'error')
        setVariants([])
      } else {
        const rows = variantsResult.data ?? []
        setVariants(rows)
        setDraft(Object.fromEntries(rows.map((v) => [v.variant_id, v.is_managed ? String(v.on_hand) : ''])))
      }

      setMovements(movementsResult.error ? [] : (movementsResult.data ?? []))
      if (movementsResult.error) showToast(movementsResult.error, 'error')

      setAssociatedCombos(associatedCombosResult.error ? [] : (associatedCombosResult.data ?? []))
      if (associatedCombosResult.error) showToast(associatedCombosResult.error, 'error')
    })

    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- showToast es estable; el remount por key ya cubre el cambio de producto.
  }, [row.product_id, productType])

  const pendingChanges = useMemo<PendingChange[]>(() => {
    if (!variants) return []
    const changes: PendingChange[] = []
    for (const variant of variants) {
      const raw = (draft[variant.variant_id] ?? '').trim()
      if (raw === '') continue
      const parsed = parseVariantStockInput(raw)
      if (parsed === null) continue
      const current = variant.is_managed ? (variant.on_hand ?? 0) : null
      if (current === parsed) continue
      changes.push({ variant, newValue: parsed })
    }
    return changes
  }, [variants, draft])

  const hasInvalidEntries = useMemo(
    () => (variants ?? []).some((v) => {
      const raw = (draft[v.variant_id] ?? '').trim()
      return raw !== '' && parseVariantStockInput(raw) === null
    }),
    [variants, draft]
  )

  // Para resolver color/talla de cada movimiento del historial (InventoryMovement
  // solo trae variant_id, ver types/database.ts) contra las variantes ya
  // cargadas del mismo producto — evita otra consulta.
  const variantsById = useMemo(() => new Map((variants ?? []).map((v) => [v.variant_id, v])), [variants])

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
    const action = productType === 'cap' ? setCapVariantStockAction : setTshirtVariantStockAction

    startTransition(async () => {
      const results = await Promise.all(pendingChanges.map((change) => action(change.variant.variant_id, change.newValue, note)))
      const failedCount = results.filter((result) => result.error).length

      if (failedCount === results.length) {
        showToast(results[0]?.error ?? 'Ocurrió un error al actualizar el inventario', 'error')
        return
      }

      showToast(failedCount > 0 ? `Se actualizaron ${results.length - failedCount} de ${results.length} variantes` : 'Stock actualizado', failedCount > 0 ? 'error' : 'success')
      resetAndClose()
      router.refresh()
    })
  }

  const loading = variants === null
  const sizeOrder = productType === 'cap' ? (['U'] as const) : SIZE_ORDER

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
          ) : variants!.length === 0 ? (
            <p className="text-sm text-gray-400 dark:text-gray-500 text-center py-6">Este producto todavía no tiene variantes.</p>
          ) : (
            <VariantStockGrid variants={variants!} sizeOrder={sizeOrder} draft={draft} onChange={handleFieldChange} />
          )}

          {row.is_managed ? (
            <div className="grid grid-cols-3 gap-3 text-center bg-gray-50 dark:bg-gray-800 rounded-lg p-3">
              <div>
                <p className="text-xs text-gray-400 dark:text-gray-500">Físico</p>
                <p className="text-sm font-semibold">{row.on_hand}</p>
              </div>
              <div>
                <p className="text-xs text-gray-400 dark:text-gray-500">Reservado</p>
                <p className="text-sm font-semibold">{row.reserved}</p>
              </div>
              <div>
                <p className="text-xs text-gray-400 dark:text-gray-500">Disponible</p>
                <p className="text-sm font-semibold">{row.available}</p>
              </div>
            </div>
          ) : (
            <p className="text-xs text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800 rounded-lg p-3">
              Ninguna variante de este producto tiene inventario gestionado todavía — la disponibilidad es ilimitada en el
              checkout. Introduce la cantidad física real de cada talla para activar el seguimiento.
            </p>
          )}

          <div>
            <label className={FIELD_LABEL_CLASS} htmlFor="product-stock-note">
              Nota (opcional)
            </label>
            <input
              id="product-stock-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ej. Reposición de inventario, conteo físico..."
              className={FIELD_INPUT_CLASS}
            />
          </div>

          <div>
            <h3 className="text-sm font-semibold mb-3">Historial de movimientos</h3>
            <MovementsHistory movements={movements} variantsById={variantsById} />
          </div>

          <div>
            <h3 className="text-sm font-semibold mb-3">Combos Asociados</h3>
            <AssociatedCombosSection combos={associatedCombos} />
          </div>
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
              <p key={change.variant.variant_id}>
                {change.variant.color} / {change.variant.size}: {change.variant.is_managed ? (change.variant.on_hand ?? 0) : 'Sin gestionar'} →{' '}
                <span className="font-medium">{change.newValue}</span>
              </p>
            ))}
          </div>
        }
      />
    </>
  )
}

// Modal "Actualizar Stock" de Admin -> Stock (ver StockTable.tsx) — a
// diferencia de la versión anterior (un único input "Nuevo stock físico"
// por VARIANTE), este opera sobre el PRODUCTO completo: reutiliza el mismo
// selector de variantes agrupado por color que ya usan crear/editar
// camisetas (BulkVariantsPicker, vía VariantStockGrid) para mostrar/editar
// el inventario de cada talla/color existente, con el resumen "Físico/
// Reservado/Disponible" ya agregado (ver `row`, calculado por
// getAdminStockProductsPage) y el historial de movimientos de TODAS sus
// variantes en la misma pantalla (ver MovementsHistory). "Actualizar"
// siempre pide confirmación antes de aplicar los cambios — a diferencia del
// modal anterior, que solo confirmaba una disminución.
export default function ProductStockAdjustModal({ open, row, onClose }: ProductStockAdjustModalProps) {
  if (!open || !row || !isVariantProductType(row.product_type)) return null

  return (
    <ProductStockAdjustModalContent key={`${row.product_type}-${row.product_id}`} row={row} productType={row.product_type} onClose={onClose} />
  )
}
