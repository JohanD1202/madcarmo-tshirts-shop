'use client'

import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { getVariantInventoryMovementsAction } from '@/lib/actions/admin_stock_actions'
import { useToast } from '@/contexts/ToastContext'
import { formatOrderDate, formatOrderTime } from '@/lib/utils/format_date'
import { INVENTORY_MOVEMENT_TYPE_LABELS, INVENTORY_MOVEMENT_TYPE_BADGE_CLASSES } from '@/lib/constants/inventory_movements'
import type { AdminVariantStockRow, InventoryMovement, StockProductType } from '@/types/database'
import Modal from './Modal'

type StockMovementsDrawerProps = {
  open: boolean
  row: AdminVariantStockRow | null
  onClose: () => void
}

// Cuerpo separado y montado con key={variantId} (ver abajo): así cada
// apertura/variante distinta arranca con `movements === null` (estado
// "cargando") desde su propio useState inicial en vez de necesitar un
// setState síncrono dentro del efecto (evita
// react-hooks/set-state-in-effect) — el efecto solo llama setState dentro
// del callback async .then(), nunca de forma síncrona en su cuerpo.
function StockMovementsContent({ productType, variantId }: { productType: StockProductType; variantId: string }) {
  const { showToast } = useToast()
  const [movements, setMovements] = useState<InventoryMovement[] | null>(null)

  useEffect(() => {
    let cancelled = false

    getVariantInventoryMovementsAction(productType, variantId).then((result) => {
      if (cancelled) return

      if (result.error) {
        showToast(result.error, 'error')
        setMovements([])
        return
      }

      setMovements(result.data ?? [])
    })

    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- showToast es estable (useCallback en ToastContext); solo debe recargar si cambia variantId/productType.
  }, [productType, variantId])

  if (movements === null) {
    return (
      <div className="flex items-center justify-center py-10 text-gray-400 dark:text-gray-500">
        <Loader2 size={20} className="animate-spin" />
      </div>
    )
  }

  if (movements.length === 0) {
    return <p className="text-sm text-gray-400 dark:text-gray-500 text-center py-8">Sin movimientos registrados todavía</p>
  }

  return (
    <div className="flex flex-col gap-2 max-h-[50vh] overflow-y-auto">
      {movements.map((movement) => (
        <div key={movement.id} className="border dark:border-gray-800 rounded-lg p-3 flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <span className={`text-xs px-2 py-1 rounded-full whitespace-nowrap ${INVENTORY_MOVEMENT_TYPE_BADGE_CLASSES[movement.movement_type]}`}>
              {INVENTORY_MOVEMENT_TYPE_LABELS[movement.movement_type]}
            </span>
            <span className={`text-sm font-semibold ${movement.quantity_delta < 0 ? 'text-red-600 dark:text-red-400' : 'text-green-700 dark:text-green-400'}`}>
              {movement.quantity_delta > 0 ? '+' : ''}
              {movement.quantity_delta}
            </span>
          </div>
          <p className="text-xs text-gray-400 dark:text-gray-500">
            {formatOrderDate(movement.created_at)} · {formatOrderTime(movement.created_at)} ·{' '}
            {movement.created_by ? 'Administrador' : 'Sistema (venta)'}
          </p>
          {movement.note && <p className="text-sm text-gray-700 dark:text-gray-300">{movement.note}</p>}
        </div>
      ))}
    </div>
  )
}

// Historial de solo lectura (ver especificación, sección 13/14): sin editar
// ni borrar movimientos desde acá, es auditoría — un ajuste incorrecto se
// corrige con otro ajuste (desde StockAdjustModal), nunca modificando el
// registro histórico. Se consulta bajo demanda (al abrir), no junto con el
// listado principal: la mayoría de las filas de Admin -> Stock nunca
// necesitan que se les revise el historial.
export default function StockMovementsDrawer({ open, row, onClose }: StockMovementsDrawerProps) {
  if (!open || !row) return null

  return (
    <Modal open={open} title="Historial de movimientos" onClose={onClose} size="lg">
      <div className="mb-4">
        <p className="text-sm font-medium">{row.product_name}</p>
        <p className="text-xs text-gray-400 dark:text-gray-500">
          {row.product_reference} · {row.color} / {row.size}
        </p>
      </div>

      <StockMovementsContent key={`${row.product_type}-${row.variant_id}`} productType={row.product_type} variantId={row.variant_id} />
    </Modal>
  )
}
