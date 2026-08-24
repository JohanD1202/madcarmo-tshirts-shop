import Link from 'next/link'
import type { AdminOrderListItem } from '@/types/database'
import { formatOrderDate, formatOrderTime } from '@/lib/utils/format_date'
import { formatMoney } from '@/lib/utils/format_money'
import { formatPaymentProvider } from '@/lib/utils/format_payment_provider'
import { OrderStatusBadge, PaymentStatusBadge } from './OrderStatusBadges'
import CopyReferenceButton from '@/components/ui/CopyReferenceButton'

type OrdersTableProps = {
  orders: AdminOrderListItem[]
}

// Listado de solo lectura (sin drag & drop ni selección múltiple, a
// diferencia de TshirtList) — no necesita ser un client component. El único
// pedazo interactivo (copiar referencia) vive en su propio client component
// (CopyReferenceButton), como ya hace DeleteProductButton dentro de TshirtList.
export default function OrdersTable({ orders }: OrdersTableProps) {
  return (
    <>
      {/* Tabla — desktop */}
      <div className="hidden md:block bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b dark:border-gray-800 bg-gray-50 dark:bg-gray-800">
            <tr>
              <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Referencia</th>
              <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Fecha</th>
              <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Cliente</th>
              <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Teléfono</th>
              <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Total</th>
              <th className="text-left px-5 py-4 font-medium text-gray-500 dark:text-gray-400">Método de pago</th>
              <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Estado</th>
              <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Pago</th>
              <th className="text-right px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((order) => (
              <tr key={order.id} className="relative border-b dark:border-gray-800 last:border-0 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition cursor-pointer">
                <td className="px-6 py-4 font-medium whitespace-nowrap">
                  {/* Enlace "estirado" a todo el <tr>: position:relative en
                      la fila + position:absolute inset-0 acá lo extiende a
                      toda la fila (el <td> intermedio no tiene position
                      propio, así que no interrumpe ese cálculo). Vive como
                      hermano de CopyReferenceButton, nunca como envoltura —
                      un <button> dentro de un <a> es HTML inválido. */}
                  <Link
                    href={`/admin/pedidos/${order.id}`}
                    className="absolute inset-0"
                    aria-label={`Ver pedido ${order.reference}`}
                  />
                  <div className="flex items-center gap-2">
                    {order.reference}
                    {/* relative z-10: cualquier elemento posicionado pinta
                        por encima del contenido estático de su contenedor,
                        así que esto basta para que el botón capture su
                        propio click antes que el enlace estirado de abajo —
                        sin necesitar stopPropagation. */}
                    <span className="relative z-10">
                      <CopyReferenceButton reference={order.reference} />
                    </span>
                  </div>
                </td>
                <td className="px-6 py-4 text-gray-600 dark:text-gray-400 whitespace-nowrap">
                  <p>{formatOrderDate(order.created_at)}</p>
                  <p className="text-xs text-gray-400 dark:text-gray-500">{formatOrderTime(order.created_at)}</p>
                </td>
                <td className="px-6 py-4 max-w-[180px] truncate">{order.customer_name ?? '—'}</td>
                <td className="px-6 py-4 text-gray-600 dark:text-gray-400 whitespace-nowrap">{order.customer_phone ?? '—'}</td>
                <td className="px-6 py-4 text-gray-600 dark:text-gray-400 font-bold whitespace-nowrap">{formatMoney(order.total)}</td>
                <td className="px-6 py-4 text-gray-600 dark:text-gray-400 whitespace-nowrap">
                  {formatPaymentProvider(order.payment_provider)}
                </td>
                <td className="px-6 py-4">
                  <OrderStatusBadge status={order.status} />
                </td>
                <td className="px-6 py-4">
                  <PaymentStatusBadge status={order.payment_status} />
                </td>
                <td className="px-6 py-4 text-right text-gray-400 dark:text-gray-500">
                  Ver
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Cards — mobile */}
      <div className="md:hidden flex flex-col gap-4">
        {orders.map((order) => (
          <div key={order.id} className="relative bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-4 flex flex-col gap-2">
            {/* Mismo patrón de enlace estirado que la fila de desktop: vive
                como hermano de CopyReferenceButton, no como envoltura. */}
            <Link
              href={`/admin/pedidos/${order.id}`}
              className="absolute inset-0"
              aria-label={`Ver pedido ${order.reference}`}
            />
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <p className="font-medium truncate">{order.reference}</p>
                <span className="relative z-10">
                  <CopyReferenceButton reference={order.reference} />
                </span>
              </div>
              <p className="text-sm text-gray-600 dark:text-gray-400 font-bold shrink-0">{formatMoney(order.total)}</p>
            </div>
            <p className="text-sm text-gray-700 dark:text-gray-300 truncate">{order.customer_name ?? '—'}</p>
            <p className="text-xs text-gray-400 dark:text-gray-500">{order.customer_phone ?? '—'}</p>
            <p className="text-xs text-gray-400 dark:text-gray-500">
              {formatOrderDate(order.created_at)} · {formatOrderTime(order.created_at)} ·{' '}
              {formatPaymentProvider(order.payment_provider)}
            </p>
            <div className="flex items-center gap-2 flex-wrap mt-1">
              <OrderStatusBadge status={order.status} />
              <PaymentStatusBadge status={order.payment_status} />
            </div>

            <div className="mt-2 pt-2 border-t dark:border-gray-800">
              <span className="text-sm text-gray-500 dark:text-gray-400">Ver detalle →</span>
            </div>
          </div>
        ))}
      </div>
    </>
  )
}
