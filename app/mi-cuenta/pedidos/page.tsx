import Link from 'next/link'
import { RotateCcw } from 'lucide-react'
import { getCurrentUser } from '@/lib/auth/get_current_user'
import { getOrdersByProfile } from '@/lib/services/orders_service'
import { isOrderReturnEligible } from '@/lib/returns/return_eligibility'
import {
  RETRACTO_WINDOW_BUSINESS_DAYS,
  WARRANTY_WINDOW_CALENDAR_DAYS,
} from '@/lib/returns/return_policy'
import OrdersSection from '@/components/account/OrdersSection'

export default async function PedidosPage() {
  // Cacheada por request (ver get_current_user.ts): reutiliza el mismo
  // auth.getUser() ya resuelto por el layout raíz y app/mi-cuenta/layout.tsx.
  const user = await getCurrentUser()
  if (!user) return null

  const orders = await getOrdersByProfile(user.id)

  return (
    <OrdersSection
      orders={orders}
      renderOrderFooter={(order) =>
        isOrderReturnEligible(order.status, order.delivered_at) ? (
          <Link
            href={`/mi-cuenta/devoluciones/nueva?pedido=${order.id}`}
            className="inline-flex items-center gap-2 rounded-full border border-gray-300 px-4 py-2 text-sm font-medium transition hover:border-black hover:bg-gray-50 dark:border-gray-700 dark:hover:border-gray-300 dark:hover:bg-gray-800"
          >
            <RotateCcw size={14} />
            Solicitar devolución
          </Link>
        ) : order.status === 'delivered' ? (
          <p className="text-sm text-gray-600 dark:text-gray-400">
            El plazo para solicitar la devolución de este pedido ya venció (retracto:{' '}
            {RETRACTO_WINDOW_BUSINESS_DAYS} días hábiles desde la entrega; garantía:{' '}
            {WARRANTY_WINDOW_CALENDAR_DAYS} días).
          </p>
        ) : null
      }
    />
  )
}
