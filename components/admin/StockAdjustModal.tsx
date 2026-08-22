'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { setTshirtVariantStockAction, setCapVariantStockAction } from '@/lib/actions/admin_stock_actions'
import { useToast } from '@/contexts/ToastContext'
import type { AdminVariantStockRow } from '@/types/database'
import Modal from './Modal'
import ConfirmDialog from './ConfirmDialog'

type StockAdjustModalProps = {
  open: boolean
  row: AdminVariantStockRow | null
  onClose: () => void
}

const FIELD_LABEL_CLASS = 'block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1'
const FIELD_INPUT_CLASS =
  'w-full border dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-900 dark:text-gray-100'

// Inicializar (variante sin fila en tshirt_variant_stock, ver
// is_managed=false) y editar son la MISMA UI y la misma Server Action —
// admin_set_tshirt_variant_stock ya unifica ambos casos server-side (ver
// comentario de la migración), así que no hay razón para dos componentes.
// `reserved` se muestra pero nunca es editable (ver especificación, sección
// 5): el único input es "nuevo stock físico" (on_hand absoluto, no un
// delta) — el delta se calcula acá solo para decidir si mostrar la
// confirmación de un ajuste destructivo (disminución).
export default function StockAdjustModal({ open, row, onClose }: StockAdjustModalProps) {
  const router = useRouter()
  const { showToast } = useToast()
  const [value, setValue] = useState('')
  const [note, setNote] = useState('')
  const [confirmingDecrease, setConfirmingDecrease] = useState(false)
  const [isPending, startTransition] = useTransition()

  if (!open || !row) return null

  const currentOnHand = row.on_hand ?? 0
  const reserved = row.reserved ?? 0
  const parsed = value.trim() === '' ? null : Number(value)
  const isValid = parsed !== null && Number.isInteger(parsed) && parsed >= 0
  const delta = isValid ? parsed! - currentOnHand : null

  function resetAndClose() {
    setValue('')
    setNote('')
    setConfirmingDecrease(false)
    onClose()
  }

  function submit(newOnHand: number) {
    startTransition(async () => {
      // Fase 4A: dos RPCs paralelas (una por tipo de producto, mismo
      // criterio que reserve_tshirt_variant_stock/reserve_cap_variant_stock)
      // — se despacha acá según product_type, la UI/validación es idéntica
      // para las dos.
      const action = row!.product_type === 'cap' ? setCapVariantStockAction : setTshirtVariantStockAction
      const result = await action(row!.variant_id, newOnHand, note)

      if (result.error) {
        showToast(result.error, 'error')
        return
      }

      showToast(
        row!.is_managed ? 'Stock actualizado' : 'Inventario activado para esta variante'
      )
      resetAndClose()
      router.refresh()
    })
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!isValid || delta === null) return

    // Confirmación solo cuando el ajuste es destructivo (baja el stock) —
    // ver especificación, sección 5.
    if (delta < 0) {
      setConfirmingDecrease(true)
      return
    }

    submit(parsed!)
  }

  return (
    <>
      <Modal
        open={open && !confirmingDecrease}
        title={row.is_managed ? 'Actualizar stock' : 'Activar inventario'}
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
              type="submit"
              form="stock-adjust-form"
              disabled={!isValid || isPending}
              className="px-4 py-2 rounded-lg text-sm text-white bg-black hover:bg-gray-800 transition disabled:opacity-50 flex items-center gap-2"
            >
              {isPending && <Loader2 size={14} className="animate-spin" />}
              Guardar
            </button>
          </>
        }
      >
        <form id="stock-adjust-form" onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div>
            <p className="text-sm font-medium">{row.product_name}</p>
            <p className="text-xs text-gray-400 dark:text-gray-500">
              {row.product_reference} · {row.color} / {row.size}
            </p>
          </div>

          {row.is_managed && (
            <div className="grid grid-cols-3 gap-3 text-center bg-gray-50 dark:bg-gray-800 rounded-lg p-3">
              <div>
                <p className="text-xs text-gray-400 dark:text-gray-500">Stock físico</p>
                <p className="text-sm font-semibold">{currentOnHand}</p>
              </div>
              <div>
                <p className="text-xs text-gray-400 dark:text-gray-500">Reservado</p>
                <p className="text-sm font-semibold">{reserved}</p>
              </div>
              <div>
                <p className="text-xs text-gray-400 dark:text-gray-500">Disponible</p>
                <p className="text-sm font-semibold">{currentOnHand - reserved}</p>
              </div>
            </div>
          )}

          {!row.is_managed && (
            <p className="text-xs text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800 rounded-lg p-3">
              Esta variante todavía no tiene inventario gestionado — la disponibilidad es ilimitada en el checkout.
              Introduce la cantidad física real para activar el seguimiento.
            </p>
          )}

          <div>
            <label className={FIELD_LABEL_CLASS} htmlFor="new-on-hand">
              Nuevo stock físico
            </label>
            <input
              id="new-on-hand"
              type="number"
              min={0}
              step={1}
              inputMode="numeric"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={String(currentOnHand)}
              className={FIELD_INPUT_CLASS}
              autoFocus
            />
            {delta !== null && (
              <p className={`text-xs mt-1 ${delta < 0 ? 'text-red-600 dark:text-red-400' : 'text-green-700 dark:text-green-400'}`}>
                Resultado: {delta > 0 ? '+' : ''}
                {delta}
              </p>
            )}
          </div>

          <div>
            <label className={FIELD_LABEL_CLASS} htmlFor="stock-note">
              Nota (opcional)
            </label>
            <input
              id="stock-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ej. Reposición de inventario, conteo físico..."
              className={FIELD_INPUT_CLASS}
            />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={confirmingDecrease}
        title="¿Disminuir el stock?"
        danger
        confirmLabel="Sí, disminuir"
        pending={isPending}
        onCancel={() => setConfirmingDecrease(false)}
        onConfirm={() => {
          setConfirmingDecrease(false)
          if (parsed !== null) submit(parsed)
        }}
        description={
          <>
            <p>
              {row.product_name} · {row.color} / {row.size}
            </p>
            <p className="mt-2">
              Stock actual: <span className="font-medium">{currentOnHand}</span> → Nuevo stock:{' '}
              <span className="font-medium">{parsed}</span> ({delta})
            </p>
          </>
        }
      />
    </>
  )
}
