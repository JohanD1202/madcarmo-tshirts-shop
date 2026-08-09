import {
  ORDER_STATUS_BADGE_CLASSES,
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_BADGE_CLASSES,
  PAYMENT_STATUS_LABELS,
} from '@/lib/constants/order_status'
import type { OrderStatus, OrderPaymentStatus } from '@/types/database'

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return (
    <span className={`text-xs px-2 py-1 rounded-full whitespace-nowrap ${ORDER_STATUS_BADGE_CLASSES[status]}`}>
      {ORDER_STATUS_LABELS[status]}
    </span>
  )
}

// null: el pedido no tiene ninguna fila de payment asociada todavía (no
// debería ocurrir en pedidos creados por create_checkout_order, pero no se
// asume — ver getAdminOrdersPage/getAdminOrder).
export function PaymentStatusBadge({ status }: { status: OrderPaymentStatus | null }) {
  if (!status) {
    return <span className="text-xs px-2 py-1 rounded-full whitespace-nowrap bg-gray-100 dark:bg-gray-800 text-gray-400 dark:text-gray-500">—</span>
  }

  return (
    <span className={`text-xs px-2 py-1 rounded-full whitespace-nowrap ${PAYMENT_STATUS_BADGE_CLASSES[status]}`}>
      {PAYMENT_STATUS_LABELS[status]}
    </span>
  )
}
