import Link from 'next/link'
import {
  DASHBOARD_PERIODS,
  DASHBOARD_PERIOD_LABELS,
  type DashboardPeriod,
} from '@/lib/dashboard/dashboard_period'

// Selector de período — enlaces `?period=…` (sin estado de cliente, misma
// mecánica que AnalyticsPeriodTabs). El período SOLO afecta a los datos
// comerciales del Dashboard.
export default function DashboardPeriodTabs({ active }: { active: DashboardPeriod }) {
  return (
    <div
      className="flex gap-1 rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-1"
      aria-label="Período del Dashboard"
    >
      {DASHBOARD_PERIODS.map((period) => {
        const isActive = period === active
        return (
          <Link
            key={period}
            href={period === '7d' ? '/admin' : `/admin?period=${period}`}
            aria-current={isActive ? 'page' : undefined}
            className={`px-3 sm:px-4 py-1.5 rounded-md text-xs sm:text-sm transition ${
              isActive
                ? 'bg-black text-white dark:bg-white dark:text-black font-medium'
                : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800'
            }`}
          >
            {DASHBOARD_PERIOD_LABELS[period]}
          </Link>
        )
      })}
    </div>
  )
}
