import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/auth/require_admin'
import { getAdminDashboard } from '@/lib/services/admin_dashboard_service'
import {
  DEFAULT_DASHBOARD_PERIOD,
  isDashboardPeriod,
  type DashboardPeriod,
} from '@/lib/dashboard/dashboard_period'
import { isProductRankSort, type ProductRankSort } from '@/lib/dashboard/dashboard_products'

import DashboardPeriodTabs from '@/components/admin/dashboard/DashboardPeriodTabs'
import SectionCard from '@/components/admin/dashboard/SectionCard'
import SectionError from '@/components/admin/dashboard/SectionError'
import KpiGrid from '@/components/admin/dashboard/KpiGrid'
import SalesChart from '@/components/admin/dashboard/SalesChart'
import ActivityFeed from '@/components/admin/dashboard/ActivityFeed'
import AttentionPanel from '@/components/admin/dashboard/AttentionPanel'
import StoreStatusPanel from '@/components/admin/dashboard/StoreStatusPanel'
import TopProductsCard from '@/components/admin/dashboard/TopProductsCard'
import SalesByTypeCard from '@/components/admin/dashboard/SalesByTypeCard'
import ActiveCampaignCard from '@/components/admin/dashboard/ActiveCampaignCard'
import QuickActions from '@/components/admin/dashboard/QuickActions'
import AdminOverviewGrid from '@/components/admin/dashboard/AdminOverviewGrid'

// El Dashboard es una pantalla de control: RESUME, DETECTA y DA ACCESO
// RÁPIDO. Cada sección se carga de forma aislada en el servicio
// (Promise.allSettled) — si una falla, se muestra <SectionError/> y el
// resto del Dashboard sigue en pie. Autorización: misma defensa en
// profundidad que app/admin/analytics/page.tsx (además del layout de /admin
// y de proxy.ts).
export default async function AdminDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; top?: string }>
}) {
  try {
    await requireAdmin()
  } catch {
    redirect('/')
  }

  const sp = await searchParams
  const period: DashboardPeriod = isDashboardPeriod(sp.period) ? sp.period : DEFAULT_DASHBOARD_PERIOD
  const topSort: ProductRankSort = isProductRankSort(sp.top) ? sp.top : 'unidades'

  const data = await getAdminDashboard(period)

  return (
    <div className="flex flex-col gap-6">
      {/* 1 · Encabezado + saludo */}
      <header className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">Dashboard</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            {data.greeting}. Esto es lo que está pasando en Madcarmo.
          </p>
        </div>
        <DashboardPeriodTabs active={period} />
      </header>

      {/* 2 · Resumen de hoy — KPIs comerciales */}
      <section>
        <h2 className="text-base sm:text-lg font-semibold text-gray-900 dark:text-gray-100 mb-3">
          Resumen · {periodHeading(period)}
        </h2>
        {data.commercial.ok ? (
          <KpiGrid kpis={data.commercial.kpis} period={period} />
        ) : (
          <SectionError title="Resumen" />
        )}
      </section>

      {/* 2b · Resumen administrativo — totales globales del catálogo (no
          dependen del período). Complementa los KPIs comerciales sin
          reemplazar las secciones de Camisetas/Gorras/Combos/etc. */}
      <section>
        <h2 className="text-base sm:text-lg font-semibold text-gray-900 dark:text-gray-100 mb-3">
          Resumen administrativo
        </h2>
        {data.overview.ok ? (
          <AdminOverviewGrid stats={data.overview.stats} />
        ) : (
          <SectionError title="Resumen administrativo" />
        )}
      </section>

      {/* 3 · Ventas + Actividad reciente */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {data.commercial.ok ? (
            <SectionCard title="Ventas" href="/admin/pedidos" linkLabel="Ver pedidos">
              <SalesChart series={data.commercial.series} period={period} />
            </SectionCard>
          ) : (
            <SectionError title="Ventas" />
          )}
        </div>
        <div>
          {data.activity.ok ? (
            <SectionCard title="Actividad reciente">
              <ActivityFeed events={data.activity.events} />
            </SectionCard>
          ) : (
            <SectionError title="Actividad reciente" />
          )}
        </div>
      </div>

      {/* 4 · Requiere atención + Estado de la tienda */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {data.attention.ok ? (
            <SectionCard title="Requiere atención">
              <AttentionPanel alerts={data.attention.alerts} />
            </SectionCard>
          ) : (
            <SectionError title="Requiere atención" />
          )}
        </div>
        <div>
          <SectionCard title="Estado de la tienda">
            <StoreStatusPanel items={data.storeStatus} />
          </SectionCard>
        </div>
      </div>

      {/* 5 · Productos destacados + Ventas por tipo */}
      <div className="grid gap-4 lg:grid-cols-2">
        {data.commercial.ok ? (
          <SectionCard title="Productos destacados">
            <TopProductsCard
              products={data.commercial.topProducts[topSort]}
              sort={topSort}
              period={period}
            />
          </SectionCard>
        ) : (
          <SectionError title="Productos destacados" />
        )}
        {data.commercial.ok ? (
          <SectionCard title="Ventas por tipo">
            <SalesByTypeCard data={data.commercial.salesByType} />
          </SectionCard>
        ) : (
          <SectionError title="Ventas por tipo" />
        )}
      </div>

      {/* 6 · Campaña activa + Acciones rápidas */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div>
          {data.campaign.ok ? (
            <SectionCard title="Campaña activa" href="/admin/campanas" linkLabel="Ver campañas">
              <ActiveCampaignCard summary={data.campaign.summary} period={period} />
            </SectionCard>
          ) : (
            <SectionError title="Campaña activa" />
          )}
        </div>
        <div className="lg:col-span-2">
          <SectionCard title="Acciones rápidas">
            <QuickActions />
          </SectionCard>
        </div>
      </div>
    </div>
  )
}

function periodHeading(period: DashboardPeriod): string {
  switch (period) {
    case 'hoy':
      return 'hoy'
    case '7d':
      return 'últimos 7 días'
    case '30d':
      return 'últimos 30 días'
    case '90d':
      return 'últimos 90 días'
  }
}
