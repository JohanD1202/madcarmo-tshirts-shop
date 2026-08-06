import type { MyOrderListItem } from '@/types/database'
import { OrderStatusBadge } from '@/components/admin/OrderStatusBadges'
import { formatOrderDate } from '@/lib/utils/format_date'
import { formatMoney } from '@/lib/utils/format_money'

export default function OrdersSection({ orders }: { orders: MyOrderListItem[] }) {
  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 sm:p-8">
      <h2 className="text-lg font-semibold mb-6">Pedidos</h2>

      {orders.length === 0 ? (
        <p className="text-sm text-gray-500">Aún no tienes pedidos.</p>
      ) : (
        <div className="flex flex-col divide-y divide-gray-100">
          {orders.map((order) => (
            <div key={order.id} className="flex items-center justify-between gap-4 py-4 first:pt-0 last:pb-0">
              <div>
                <p className="text-sm font-medium">{order.reference}</p>
                <p className="text-xs text-gray-400 mt-0.5">{formatOrderDate(order.created_at)}</p>
              </div>
              <div className="flex items-center gap-4 shrink-0">
                <OrderStatusBadge status={order.status} />
                <p className="text-sm font-semibold w-24 text-right">{formatMoney(order.total)}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
