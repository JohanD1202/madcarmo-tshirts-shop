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
import {
  getAdminSearchConsoleDashboard,
  isSearchConsoleDashboardEmpty,
} from '@/lib/services/admin_search_console_service'
import SearchConsoleKpiGrid from '@/components/admin/analytics/SearchConsoleKpiGrid'
import SearchConsoleChart from '@/components/admin/analytics/SearchConsoleChart'
import SearchConsoleTable from '@/components/admin/analytics/SearchConsoleTable'
import {
  getSatisfactionSurveyDashboard,
  isSatisfactionDashboardEmpty,
} from '@/lib/services/satisfaction_survey_service'
import SatisfactionKpiGrid from '@/components/admin/analytics/SatisfactionKpiGrid'
import SatisfactionBreakdown from '@/components/admin/analytics/SatisfactionBreakdown'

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

  // GA4 y Search Console son independientes: cada servicio captura sus
  // propios errores y devuelve un objeto de resultado (nunca lanza), así que
  // un fallo de Search Console no puede tumbar la sección de Google Analytics
  // ni la página. Se piden en paralelo.
  const [result, gscResult, satisfactionResult] = await Promise.all([
    getAdminAnalyticsDashboard(period),
    getAdminSearchConsoleDashboard(period),
    getSatisfactionSurveyDashboard(period),
  ])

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

      {/* ──────────────────────────────────────────────────────────────
          GOOGLE SEARCH CONSOLE — sección independiente, debajo de todo lo
          de Google Analytics. Reutiliza el selector de período de arriba
          (lee el mismo ?period=…). Su propio estado de error/vacío/sin
          configurar; nunca afecta a la sección de GA4. */}
      <section className="mt-16 pt-12 border-t dark:border-gray-800">
        <h2 className="text-xl font-semibold mb-2">Google Search Console</h2>
        <p className="text-xs text-gray-400 dark:text-gray-500 mb-8">
          Datos de Google Search. Search Console publica con 2-3 días de retraso: los días más
          recientes pueden aparecer sin datos.
        </p>

        {gscResult.ok === false ? (
          <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 px-6 py-12 text-center text-gray-400 dark:text-gray-500">
            {gscResult.reason === 'not_configured'
              ? 'Google Search Console no está configurado.'
              : 'No se pudieron cargar las métricas de Google Search Console.'}
          </div>
        ) : isSearchConsoleDashboardEmpty(gscResult.data) ? (
          <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 px-6 py-12 text-center text-gray-400 dark:text-gray-500">
            No hay datos de Search Console para este período.
          </div>
        ) : (
          <div className="flex flex-col gap-8">
            <SearchConsoleKpiGrid kpis={gscResult.data.kpis} />
            <SearchConsoleChart series={gscResult.data.timeSeries} />
            <SearchConsoleTable
              title="Principales búsquedas"
              hint="Top 20 consultas por clics del período."
              labelHeader="Consulta"
              rows={gscResult.data.queries}
              emptyText="Sin consultas para este período."
            />
            <SearchConsoleTable
              title="Principales páginas"
              hint="Top 20 páginas por clics del período."
              labelHeader="Página"
              rows={gscResult.data.pages}
              monoLabel
              emptyText="Sin páginas para este período."
            />
            <SearchConsoleTable
              title="Dispositivos"
              labelHeader="Dispositivo"
              rows={gscResult.data.devices}
              emptyText="Sin datos por dispositivo para este período."
            />
          </div>
        )}
      </section>

      {/* ──────────────────────────────────────────────────────────────
          ENCUESTAS DE SATISFACCIÓN (NPS) — sección independiente, debajo de
          Search Console. Reutiliza el MISMO selector de período de arriba
          (lee el mismo ?period=…). Los datos salen de Supabase
          (satisfaction_surveys, RLS is_admin), NO de una API externa; su
          propio estado de error / "sin respuestas". Nunca afecta a las
          secciones de GA4 ni de Search Console. */}
      <section className="mt-16 pt-12 border-t dark:border-gray-800">
        <h2 className="text-xl font-semibold mb-2">Encuestas de satisfacción</h2>
        <p className="text-xs text-gray-400 dark:text-gray-500 mb-8">
          Respuestas de la encuesta «Cuéntanos tu experiencia» en el período seleccionado.
          NPS = % promotores − % detractores; los pasivos (7-8) se muestran pero no entran en la
          fórmula.
        </p>

        {satisfactionResult.ok === false ? (
          <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 px-6 py-12 text-center text-gray-400 dark:text-gray-500">
            No se pudieron cargar las encuestas de satisfacción.
          </div>
        ) : isSatisfactionDashboardEmpty(satisfactionResult.data) ? (
          <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 px-6 py-12 text-center text-gray-400 dark:text-gray-500">
            Sin suficientes respuestas todavía.
          </div>
        ) : (
          <div className="flex flex-col gap-8">
            <SatisfactionKpiGrid stats={satisfactionResult.data.stats} />
            <SatisfactionBreakdown data={satisfactionResult.data} />
          </div>
        )}
      </section>
    </div>
  )
}
