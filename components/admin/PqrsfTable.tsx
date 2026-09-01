import Link from 'next/link'
import { formatOrderDate, formatOrderTime } from '@/lib/utils/format_date'
import { PQRSF_CASE_TYPE_LABELS } from '@/lib/pqrsf/pqrsf_constants'
import type { PqrsfListItem } from '@/types/database'
import CopyReferenceButton from '@/components/ui/CopyReferenceButton'
import PqrsfDeadlineBadge from '@/components/pqrsf/PqrsfDeadlineBadge'
import { PqrsfStatusBadge } from './PqrsfStatusBadge'

// Listado de solo lectura (el cambio de estado vive en el detalle) — mismo
// patrón que OrdersTable: tabla en desktop, cards en móvil, enlace
// "estirado" a toda la fila. "Asunto" ya no se muestra acá (sigue en el
// detalle); "Plazo Máximo" se muestra entre Fecha y Cliente.
export default function PqrsfTable({ items }: { items: PqrsfListItem[] }) {
  return (
    <>
      {/* Tabla — desktop */}
      <div className="hidden md:block bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b dark:border-gray-800 bg-gray-50 dark:bg-gray-800">
            <tr>
              <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Radicado</th>
              <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Fecha</th>
              <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Plazo máximo</th>
              <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Cliente</th>
              <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Tipo de caso</th>
              <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Motivo</th>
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
                    href={`/admin/pqrsf/${item.id}`}
                    className="absolute inset-0"
                    aria-label={`Ver PQRSF ${item.radicado}`}
                  />
                  <span className="relative z-10 inline-flex items-center gap-2">
                    {item.radicado}
                    <CopyReferenceButton reference={item.radicado} entityLabel="Radicado" />
                  </span>
                </td>
                <td className="px-6 py-4 text-gray-600 dark:text-gray-400 whitespace-nowrap">
                  <p>{formatOrderDate(item.created_at)}</p>
                  <p className="text-xs text-gray-400 dark:text-gray-500">{formatOrderTime(item.created_at)}</p>
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <PqrsfDeadlineBadge createdAt={item.created_at} status={item.status} />
                </td>
                <td className="px-6 py-4 max-w-[180px] truncate">{item.full_name}</td>
                <td className="px-6 py-4 text-gray-600 dark:text-gray-400 whitespace-nowrap">
                  {PQRSF_CASE_TYPE_LABELS[item.case_type]}
                </td>
                <td className="px-6 py-4 max-w-[180px] truncate text-gray-600 dark:text-gray-400">{item.reason}</td>
                <td className="px-6 py-4">
                  <PqrsfStatusBadge status={item.status} />
                </td>
                <td className="px-6 py-4 text-right text-gray-400 dark:text-gray-500">Ver</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Cards — mobile */}
      <div className="md:hidden flex flex-col gap-4">
        {items.map((item) => (
          <div
            key={item.id}
            className="relative bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-4 flex flex-col gap-2"
          >
            <Link
              href={`/admin/pqrsf/${item.id}`}
              className="absolute inset-0"
              aria-label={`Ver PQRSF ${item.radicado}`}
            />
            <div className="flex items-center justify-between gap-2">
              <span className="relative z-10 inline-flex items-center gap-2 min-w-0">
                <span className="font-medium truncate">{item.radicado}</span>
                <CopyReferenceButton reference={item.radicado} entityLabel="Radicado" />
              </span>
              <PqrsfStatusBadge status={item.status} />
            </div>
            <p className="text-xs text-gray-400 dark:text-gray-500">
              {formatOrderDate(item.created_at)} · {formatOrderTime(item.created_at)}
            </p>
            <div>
              <p className="text-[11px] uppercase tracking-wide text-gray-400 dark:text-gray-500">Plazo máximo</p>
              <PqrsfDeadlineBadge createdAt={item.created_at} status={item.status} variant="inline" />
            </div>
            <p className="text-sm text-gray-700 dark:text-gray-300 truncate">{item.full_name}</p>
            <p className="text-sm text-gray-600 dark:text-gray-400 truncate">
              {PQRSF_CASE_TYPE_LABELS[item.case_type]} · {item.reason}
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
