import Image from 'next/image'
import type { MyOrderWithItems } from '@/types/database'
import { OrderStatusBadge } from '@/components/admin/OrderStatusBadges'
import { formatOrderDate } from '@/lib/utils/format_date'
import { formatMoney } from '@/lib/utils/format_money'
import { formatColorName } from '@/lib/utils/format_color_name'

function OrderItemRow({ item }: { item: MyOrderWithItems['items'][number] }) {
  return (
    <div className="flex items-center gap-4 py-3 first:pt-0 last:pb-0">
      {item.image_url ? (
        <Image
          src={item.image_url}
          alt={item.product_name}
          width={56}
          height={56}
          className="w-14 h-14 object-cover rounded-lg shrink-0"
        />
      ) : (
        <div className="w-14 h-14 bg-gray-100 rounded-lg shrink-0" />
      )}

      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium truncate">{item.product_name}</p>
        <p className="text-xs text-gray-400 mt-0.5">
          Talla: {item.size} · Color: {formatColorName(item.color)}
        </p>
        <p className="text-xs text-gray-400 mt-0.5">Cantidad: {item.quantity}</p>
      </div>

      <p className="text-sm font-medium shrink-0">{formatMoney(item.unit_price)}</p>
    </div>
  )
}

function OrderCard({ order }: { order: MyOrderWithItems }) {
  return (
    <div className="border border-gray-200 rounded-xl p-5">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div>
          <h3 className="text-sm font-semibold">Pedido {order.reference}</h3>
          <p className="text-xs text-gray-400 mt-0.5">{formatOrderDate(order.created_at)}</p>
        </div>
        <div className="flex items-center gap-4 shrink-0">
          <OrderStatusBadge status={order.status} />
        </div>
      </div>

      <div className="flex flex-col divide-y divide-gray-100 border-t border-gray-100">
        {order.items.map((item) => (
          <OrderItemRow key={item.id} item={item} />
        ))}
      </div>

      <div className="flex items-center justify-between pt-4 mt-1 border-t border-gray-100">
        <span className="text-sm font-medium text-gray-500">Total</span>
        <span className="text-sm font-semibold">{formatMoney(order.total)}</span>
      </div>
    </div>
  )
}

export default function OrdersSection({ orders }: { orders: MyOrderWithItems[] }) {
  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 sm:p-8">
      <h2 className="text-lg font-semibold mb-6">Pedidos</h2>

      {orders.length === 0 ? (
        <p className="text-sm text-gray-500">Aún no tienes pedidos.</p>
      ) : (
        <div className="flex flex-col gap-4">
          {orders.map((order) => (
            <OrderCard key={order.id} order={order} />
          ))}
        </div>
      )}
    </div>
  )
}
