import Link from 'next/link'
import { formatOrderDate, formatOrderTime } from '@/lib/utils/format_date'
import type { ReturnListItem } from '@/types/database'
import CopyReferenceButton from '@/components/ui/CopyReferenceButton'
import { ReturnStatusBadge } from '@/components/returns/ReturnStatusBadge'

// Listado de solo lectura (la gestión vive en el detalle) — mismo patrón que
// PqrsfTable / OrdersTable: tabla en desktop, cards en móvil, enlace
// "estirado" a toda la fila.
export default function ReturnsTable({ items }: { items: ReturnListItem[] }) {
  return (
    <>
      <div className="hidden md:block bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b dark:border-gray-800 bg-gray-50 dark:bg-gray-800">
            <tr>
              <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Número</th>
              <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Pedido</th>
              <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Cliente</th>
              <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Fecha</th>
              <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Productos</th>
              <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Estado</th>
              <th className="text-right px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr
                key={item.id}
                className="relative border-b dark:border-gray-800 last:border-0 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition cursor-pointer"
              >
                <td className="px-6 py-4 font-medium whitespace-nowrap">
                  <Link
                    href={`/admin/devoluciones/${item.id}`}
                    className="absolute inset-0"
                    aria-label={`Ver devolución ${item.number}`}
                  />
                  <span className="relative z-10 inline-flex items-center gap-2">
                    {item.number}
                    <CopyReferenceButton reference={item.number} entityLabel="Número de devolución" />
                  </span>
                </td>
                <td className="px-6 py-4 text-gray-600 dark:text-gray-400 whitespace-nowrap">
                  {item.order_reference ?? '—'}
                </td>
                <td className="px-6 py-4 max-w-[180px] truncate">{item.customer_name}</td>
                <td className="px-6 py-4 text-gray-600 dark:text-gray-400 whitespace-nowrap">
                  <p>{formatOrderDate(item.created_at)}</p>
                  <p className="text-xs text-gray-400 dark:text-gray-500">{formatOrderTime(item.created_at)}</p>
                </td>
                <td className="px-6 py-4 text-gray-600 dark:text-gray-400">{item.items_count}</td>
                <td className="px-6 py-4">
                  <ReturnStatusBadge status={item.status} />
                </td>
                <td className="px-6 py-4 text-right text-gray-400 dark:text-gray-500">Ver</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="md:hidden flex flex-col gap-4">
        {items.map((item) => (
          <div
            key={item.id}
            className="relative bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-4 flex flex-col gap-2"
          >
            <Link
              href={`/admin/devoluciones/${item.id}`}
              className="absolute inset-0"
              aria-label={`Ver devolución ${item.number}`}
            />
            <div className="flex items-center justify-between gap-2">
              <span className="relative z-10 inline-flex items-center gap-2 min-w-0">
                <span className="font-medium truncate">{item.number}</span>
                <CopyReferenceButton reference={item.number} entityLabel="Número de devolución" />
              </span>
              <ReturnStatusBadge status={item.status} />
            </div>
            <p className="text-xs text-gray-400 dark:text-gray-500">
              {formatOrderDate(item.created_at)} · {formatOrderTime(item.created_at)}
            </p>
            <p className="text-sm text-gray-700 dark:text-gray-300 truncate">{item.customer_name}</p>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              {item.order_reference ? `Pedido ${item.order_reference} · ` : ''}
              {item.items_count} producto{item.items_count === 1 ? '' : 's'}
            </p>
            <div className="mt-2 pt-2 border-t dark:border-gray-800">
              <span className="text-sm text-gray-500 dark:text-gray-400">Ver detalle →</span>
            </div>
          </div>
        ))}
      </div>
    </>
  )
}
