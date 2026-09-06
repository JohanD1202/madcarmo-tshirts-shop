import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/auth/require_admin'
import {
  getAdminAnalyticsDashboard,
  isAnalyticsDashboardEmpty,
  isAnalyticsPeriod,
  type AnalyticsPeriod,
} from '@/lib/services/admin_analytics_service'
import AnalyticsPeriodTabs from '@/components/admin/analytics/AnalyticsPeriodTabs'
import AnalyticsKpiGrid from '@/components/admin/analytics/AnalyticsKpiGrid'
import AnalyticsFunnel from '@/components/admin/analytics/AnalyticsFunnel'
import AnalyticsTimeSeriesChart from '@/components/admin/analytics/AnalyticsTimeSeriesChart'
import AnalyticsTopProductsTable, {
  type ProductSort,
  isProductSort,
} from '@/components/admin/analytics/AnalyticsTopProductsTable'

// Autorización: además del requireAdmin() del layout de /admin y del
// redirect de proxy.ts, esta página repite la verificación server-side —
// misma defensa en profundidad que app/admin/layout.tsx, y hace explícito
// que Analytics (datos de una API externa) solo lo ve un admin.
export default async function AdminAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; sort?: string }>
}) {
  try {
    await requireAdmin()
  } catch {
    redirect('/')
  }

  const sp = await searchParams
  const period: AnalyticsPeriod = isAnalyticsPeriod(sp.period) ? sp.period : '7d'
  const sort: ProductSort = isProductSort(sp.sort) ? sp.sort : 'views'

  const result = await getAdminAnalyticsDashboard(period)

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
        <h1 className="text-2xl font-semibold">Analytics</h1>
        <AnalyticsPeriodTabs active={period} />
      </div>

      {result.ok === false ? (
        <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 px-6 py-12 text-center text-gray-400 dark:text-gray-500">
          {result.reason === 'not_configured'
            ? 'Google Analytics Data API todavía no está configurada.'
            : 'No se pudieron cargar las métricas de Google Analytics.'}
        </div>
      ) : isAnalyticsDashboardEmpty(result.data) ? (
        <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 px-6 py-12 text-center text-gray-400 dark:text-gray-500">
          No hay datos disponibles para este período.
        </div>
      ) : (
        <div className="flex flex-col gap-8">
          <AnalyticsKpiGrid kpis={result.data.kpis} />
          <AnalyticsFunnel steps={result.data.funnel} />
          <AnalyticsTimeSeriesChart series={result.data.timeSeries} />
          <AnalyticsTopProductsTable products={result.data.topProducts} period={period} sort={sort} />
        </div>
      )}
    </div>
  )
}
