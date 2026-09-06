import Link from 'next/link'
import {
  ANALYTICS_PERIODS,
  ANALYTICS_PERIOD_LABELS,
  type AnalyticsPeriod,
} from '@/lib/services/admin_analytics_service'

// Selector de período — enlaces `?period=…` (sin estado de cliente, misma
// mecánica que la paginación de /admin/clientes). Cambiar de período
// vuelve al orden por defecto de la tabla de productos (sort=views).
export default function AnalyticsPeriodTabs({ active }: { active: AnalyticsPeriod }) {
  return (
    <div className="flex gap-1 rounded-lg border dark:border-gray-800 bg-white dark:bg-gray-900 p-1">
      {ANALYTICS_PERIODS.map((period) => {
        const isActive = period === active
        return (
          <Link
            key={period}
            href={`/admin/analytics?period=${period}`}
            aria-current={isActive ? 'page' : undefined}
            className={`px-4 py-1.5 rounded-md text-sm transition ${
              isActive
                ? 'bg-black text-white dark:bg-white dark:text-black font-medium'
                : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800'
            }`}
          >
            {ANALYTICS_PERIOD_LABELS[period]}
          </Link>
        )
      })}
    </div>
  )
}
