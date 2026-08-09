'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { updateOrderStatusAction } from '@/lib/actions/admin_orders_actions'
import { useToast } from '@/contexts/ToastContext'
import { ORDER_STATUS_VALUES, ORDER_STATUS_LABELS } from '@/lib/constants/order_status'
import type { OrderStatus } from '@/types/database'
import { OrderStatusBadge } from './OrderStatusBadges'
import ConfirmDialog from './ConfirmDialog'

type OrderStatusManagerProps = {
  orderId: string
  reference: string
  status: OrderStatus
}

function ConfirmRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="mt-2 first:mt-0">
      <p className="text-xs text-gray-400 dark:text-gray-500">{label}</p>
      <p className="text-sm text-black dark:text-gray-100">{value}</p>
    </div>
  )
}

// Badge + select + diálogo de confirmación, todo en un mismo componente:
// así el badge (visible acá y en la ficha del pedido, ver page.tsx) y el
// select comparten una única fuente de verdad (`value`) y se actualizan
// juntos en el momento exacto en que el servidor responde, sin depender de
// que dos componentes separados terminen de sincronizarse por su cuenta.
export default function OrderStatusManager({ orderId, reference, status }: OrderStatusManagerProps) {
  const router = useRouter()
  const { showToast } = useToast()
  const [value, setValue] = useState(status)
  // Selección todavía no confirmada por el usuario — mientras no sea null,
  // el ConfirmDialog está abierto y NADA se ha enviado al servidor.
  const [pendingStatus, setPendingStatus] = useState<OrderStatus | null>(null)
  const [isPending, startTransition] = useTransition()

  function requestChange(next: OrderStatus) {
    if (next === value || isPending) return
    setPendingStatus(next)
  }

  function cancelChange() {
    setPendingStatus(null)
  }

  function confirmChange() {
    if (!pendingStatus) return
    const next = pendingStatus
    setPendingStatus(null)

    startTransition(async () => {
      const result = await updateOrderStatusAction(orderId, next)
      if (result.error) {
        showToast(result.error, 'error')
        return
      }
      // El badge/select se actualizan acá, en cuanto el servidor confirma —
      // no antes (no hay salto optimista previo a la confirmación) y sin
      // esperar una recarga completa de la página.
      setValue(next)
      showToast('Estado del pedido actualizado')
      router.refresh()
    })
  }

  return (
    <div className="flex items-center gap-2 flex-wrap">
      <OrderStatusBadge status={value} />

      <select
        value={value}
        disabled={isPending}
        onChange={(e) => requestChange(e.target.value as OrderStatus)}
        aria-label="Estado del pedido"
        className="border dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-900 dark:text-gray-100 disabled:opacity-50"
      >
        {ORDER_STATUS_VALUES.map((option) => (
          <option key={option} value={option}>
            {ORDER_STATUS_LABELS[option]}
          </option>
        ))}
      </select>

      {isPending && <Loader2 size={16} className="animate-spin text-gray-400 dark:text-gray-500" aria-label="Actualizando..." />}

      <ConfirmDialog
        open={pendingStatus !== null}
        title="¿Cambiar estado del pedido?"
        description={
          pendingStatus && (
            <>
              <ConfirmRow label="Pedido" value={reference} />
              <ConfirmRow label="Estado actual" value={ORDER_STATUS_LABELS[value]} />
              <ConfirmRow label="Nuevo estado" value={ORDER_STATUS_LABELS[pendingStatus]} />
            </>
          )
        }
        confirmLabel="Aceptar"
        cancelLabel="Cancelar"
        onCancel={cancelChange}
        onConfirm={confirmChange}
      />
    </div>
  )
}
