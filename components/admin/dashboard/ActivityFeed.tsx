import Link from 'next/link'
import { MessageSquareText, Package, RotateCcw, ShoppingCart, UserPlus } from 'lucide-react'
import { formatOrderDate, formatOrderTime } from '@/lib/utils/format_date'
import type { ActivityEvent, ActivityKind } from '@/lib/dashboard/dashboard_activity'

const ICONS: Record<ActivityKind, typeof Package> = {
  order_new: ShoppingCart,
  order_status: Package,
  customer_new: UserPlus,
  return_new: RotateCcw,
  pqrsf_new: MessageSquareText,
}

// Actividad reciente — eventos REALES (pedidos, cambios de estado, primeras
// compras, devoluciones, PQRSF). Cada fila enlaza a su sección.
export default function ActivityFeed({ events }: { events: ActivityEvent[] }) {
  if (events.length === 0) {
    return <p className="text-sm text-gray-400 dark:text-gray-500 py-6 text-center">No hay actividad reciente.</p>
  }

  return (
    <ul className="flex flex-col divide-y divide-gray-100 dark:divide-gray-800 -my-2">
      {events.map((event) => {
        const Icon = ICONS[event.kind]
        return (
          <li key={event.id} className="py-2.5">
            <Link href={event.href} className="group flex items-start gap-3">
              <span className="mt-0.5 shrink-0 rounded-lg bg-gray-100 dark:bg-gray-800 p-1.5 text-gray-600 dark:text-gray-300">
                <Icon size={14} aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm text-gray-800 dark:text-gray-200 group-hover:text-black dark:group-hover:text-white truncate">
                  {event.text}
                </span>
                <span className="block text-xs text-gray-400 dark:text-gray-500">
                  {formatOrderDate(event.at)} · {formatOrderTime(event.at)}
                </span>
              </span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
