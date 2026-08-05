import Link from 'next/link'
import type { AdminOrderListItem } from '@/types/database'
import { formatOrderDate, formatOrderTime } from '@/lib/utils/format_date'
import { OrderStatusBadge, PaymentStatusBadge } from './OrderStatusBadges'

type OrdersTableProps = {
  orders: AdminOrderListItem[]
}

// Listado de solo lectura (sin drag & drop ni selección múltiple, a
// diferencia de TshirtList) — no necesita ser un client component.
export default function OrdersTable({ orders }: OrdersTableProps) {
  return (
    <>
      {/* Tabla — desktop */}
      <div className="hidden md:block bg-white rounded-2xl border overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b bg-gray-50">
            <tr>
              <th className="text-left px-6 py-4 font-medium text-gray-500">Referencia</th>
              <th className="text-left px-6 py-4 font-medium text-gray-500">Fecha</th>
              <th className="text-left px-6 py-4 font-medium text-gray-500">Cliente</th>
              <th className="text-left px-6 py-4 font-medium text-gray-500">Teléfono</th>
              <th className="text-left px-6 py-4 font-medium text-gray-500">Total</th>
              <th className="text-left px-6 py-4 font-medium text-gray-500">Estado</th>
              <th className="text-left px-6 py-4 font-medium text-gray-500">Pago</th>
              <th className="text-right px-6 py-4 font-medium text-gray-500">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((order) => (
              <tr key={order.id} className="border-b last:border-0">
                <td className="px-6 py-4 font-medium whitespace-nowrap">{order.reference}</td>
                <td className="px-6 py-4 text-gray-600 whitespace-nowrap">
                  <p>{formatOrderDate(order.created_at)}</p>
                  <p className="text-xs text-gray-400">{formatOrderTime(order.created_at)}</p>
                </td>
                <td className="px-6 py-4">{order.customer_name ?? '—'}</td>
                <td className="px-6 py-4 text-gray-600 whitespace-nowrap">{order.customer_phone ?? '—'}</td>
                <td className="px-6 py-4 text-gray-600 whitespace-nowrap">${order.total.toLocaleString('es-CO')}</td>
                <td className="px-6 py-4">
                  <OrderStatusBadge status={order.status} />
                </td>
                <td className="px-6 py-4">
                  <PaymentStatusBadge status={order.payment_status} />
                </td>
                <td className="px-6 py-4 text-right">
                  <Link href={`/admin/pedidos/${order.id}`} className="text-gray-500 hover:text-black transition">
                    Ver
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Cards — mobile */}
      <div className="md:hidden flex flex-col gap-4">
        {orders.map((order) => (
          <Link
            key={order.id}
            href={`/admin/pedidos/${order.id}`}
            className="bg-white rounded-2xl border p-4 flex flex-col gap-2 hover:border-black transition"
          >
            <div className="flex items-center justify-between">
              <p className="font-medium">{order.reference}</p>
              <p className="text-sm text-gray-600">${order.total.toLocaleString('es-CO')}</p>
            </div>
            <p className="text-sm text-gray-700">{order.customer_name ?? '—'}</p>
            <p className="text-xs text-gray-400">{order.customer_phone ?? '—'}</p>
            <p className="text-xs text-gray-400">
              {formatOrderDate(order.created_at)} · {formatOrderTime(order.created_at)}
            </p>
            <div className="flex items-center gap-2 mt-1">
              <OrderStatusBadge status={order.status} />
              <PaymentStatusBadge status={order.payment_status} />
            </div>
          </Link>
        ))}
      </div>
    </>
  )
}
