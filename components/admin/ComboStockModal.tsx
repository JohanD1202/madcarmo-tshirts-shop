'use client'

import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { getComboStockSummaryAction, type ComboStockSummary } from '@/lib/actions/admin_stock_actions'
import { formatDraftComboAvailability } from '@/lib/combos/combo_draft_availability'
import { useToast } from '@/contexts/ToastContext'
import type { AdminStockProductRow } from '@/types/database'
import Modal from './Modal'

type ComboStockModalProps = {
  open: boolean
  row: AdminStockProductRow | null
  onClose: () => void
}

// Mismo estilo "campo informativo, no editable" que ya usa el campo "Combos
// Armables" de ComboForm.tsx (fondo grisáceo, cursor-not-allowed) — acá se
// reutiliza para los tres campos de este modal.
const READONLY_INPUT_CLASS =
  'w-full border border-gray-200 dark:border-gray-800 rounded-lg px-4 py-3 outline-none text-sm bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400 cursor-not-allowed'

// "Camisetas"/"Gorras" son sumas de unidades RAW (ver
// sumRawComponentAvailability) — null tiene el mismo significado "sin
// límite conocido" que en el resto del sistema de stock, nunca se muestra
// un 0 inventado.
function formatRawAvailability(value: number | null): string {
  return value === null ? 'Sin límite (ningún componente gestionado todavía)' : String(value)
}

// Cuerpo separado y montado con key={comboId} (mismo patrón que ya usaba
// StockMovementsDrawer.tsx): así cada combo distinto arranca con
// `summary === null` (estado "cargando") desde su propio useState inicial
// en vez de necesitar un setState síncrono dentro del efecto (evita
// react-hooks/set-state-in-effect) — el efecto solo llama setState dentro
// del callback async .then(), nunca de forma síncrona en su cuerpo.
function ComboStockModalContent({ row, onClose }: { row: AdminStockProductRow; onClose: () => void }) {
  const { showToast } = useToast()
  const [summary, setSummary] = useState<ComboStockSummary | null>(null)

  useEffect(() => {
    let cancelled = false

    getComboStockSummaryAction(row.product_id).then((result) => {
      if (cancelled) return

      if (result.error) {
        showToast(result.error, 'error')
        onClose()
        return
      }

      setSummary(result.data ?? null)
    })

    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- showToast/onClose son estables entre renders relevantes; el remount por key ya cubre el cambio de combo.
  }, [row.product_id])

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="text-sm font-medium">{row.product_name}</p>
        <p className="text-xs text-gray-400 dark:text-gray-500">{row.product_reference}</p>
      </div>

      {summary === null ? (
        <div className="flex items-center justify-center py-10 text-gray-400 dark:text-gray-500">
          <Loader2 size={20} className="animate-spin" />
        </div>
      ) : (
        <>
          <div>
            <label className="block text-sm font-medium mb-2">Camisetas</label>
            <input type="text" readOnly disabled value={formatRawAvailability(summary.tshirtsAvailable)} className={READONLY_INPUT_CLASS} />
          </div>
          <div>
            <label className="block text-sm font-medium mb-2">Gorras</label>
            <input type="text" readOnly disabled value={formatRawAvailability(summary.capsAvailable)} className={READONLY_INPUT_CLASS} />
          </div>
          <div>
            <label className="block text-sm font-medium mb-2">Armables</label>
            <input type="text" readOnly disabled value={formatDraftComboAvailability(summary.armable)} className={READONLY_INPUT_CLASS} />
          </div>
        </>
      )}
    </div>
  )
}

// Modal informativo de un Combo en Admin -> Stock (ver StockTable.tsx) —
// a diferencia de ProductStockAdjustModal (camisetas/gorras, editable), acá
// nada es editable: un Combo nunca tiene inventario propio. Los tres campos
// (Camisetas/Gorras/Armables) reutilizan getComboStockSummaryAction, que a
// su vez reutiliza computeDraftComboAvailability TAL CUAL — la misma
// función que ya calcula "Combos Armables" en creación/edición de Combos
// (ComboForm.tsx) — nunca un cálculo distinto.
export default function ComboStockModal({ open, row, onClose }: ComboStockModalProps) {
  if (!open || !row) return null

  return (
    <Modal
      open={open}
      title="Disponibilidad del combo"
      onClose={onClose}
      footer={
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 rounded-lg text-sm border dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 transition"
        >
          Cerrar
        </button>
      }
    >
      <ComboStockModalContent key={row.product_id} row={row} onClose={onClose} />
    </Modal>
  )
}
