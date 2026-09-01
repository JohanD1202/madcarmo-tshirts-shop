import Link from 'next/link'
import { formatOrderDate } from '@/lib/utils/format_date'
import { PQRSF_CASE_TYPE_LABELS } from '@/lib/pqrsf/pqrsf_constants'
import type { CustomerPqrsfItem } from '@/types/database'
import { PqrsfStatusBadge } from './PqrsfStatusBadge'

// "PQRS activas" del cliente dentro de la ficha de Admin → Clientes
// (FASE 11). "Activas" = todavía no cerradas. Solo lectura: el detalle y el
// cambio de estado viven en /admin/pqrsf/[id]. Mismo contenedor visual que
// el resto de secciones de la ficha (bg-white rounded-2xl border p-6/p-8).
export default function AdminCustomerPqrsfSection({ items }: { items: CustomerPqrsfItem[] }) {
  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 dark:bg-gray-900 dark:border-gray-800 p-6 sm:p-8">
      <h2 className="text-lg font-semibold mb-1">PQRS activas</h2>
      <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
        Solicitudes de este cliente que todavía no están cerradas.
      </p>

      {items.length === 0 ? (
        <p className="text-sm text-gray-400 dark:text-gray-500">Este cliente no tiene PQRS activas.</p>
      ) : (
        <ul className="flex flex-col divide-y dark:divide-gray-800">
          {items.map((item) => (
            <li key={item.id} className="py-3 first:pt-0 last:pb-0">
              <Link
                href={`/admin/pqrsf/${item.id}`}
                className="flex flex-wrap items-center justify-between gap-2 group"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium group-hover:underline">{item.radicado}</p>
                  <p className="text-sm text-gray-600 dark:text-gray-400 truncate">
                    {PQRSF_CASE_TYPE_LABELS[item.case_type]} · {item.reason}
                  </p>
                  <p className="text-xs text-gray-400 dark:text-gray-500">
                    {formatOrderDate(item.created_at)}
                  </p>
                </div>
                <PqrsfStatusBadge status={item.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
