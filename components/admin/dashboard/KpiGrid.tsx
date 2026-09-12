import { DASHBOARD_COMPARISON_LABEL, type DashboardPeriod } from '@/lib/dashboard/dashboard_period'
import type { DashboardKpis, Kpi } from '@/lib/dashboard/dashboard_kpis'
import DeltaBadge from './DeltaBadge'

const numberFmt = new Intl.NumberFormat('es-CO')
const currencyFmt = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0,
})

type CardDef = { key: keyof DashboardKpis; label: string; format: 'money' | 'number' }

const CARDS: CardDef[] = [
  { key: 'revenue', label: 'Ventas', format: 'money' },
  { key: 'orders', label: 'Pedidos', format: 'number' },
  { key: 'averageTicket', label: 'Ticket promedio', format: 'money' },
  { key: 'newCustomers', label: 'Clientes nuevos', format: 'number' },
  { key: 'unitsSold', label: 'Productos vendidos', format: 'number' },
]

function KpiCard({
  label,
  kpi,
  format,
  comparisonLabel,
}: {
  label: string
  kpi: Kpi
  format: 'money' | 'number'
  comparisonLabel: string
}) {
  const value = format === 'money' ? currencyFmt.format(kpi.value) : numberFmt.format(kpi.value)
  return (
    <div className="bg-white dark:bg-gray-900 rounded-2xl p-4 sm:p-5 border border-gray-200 dark:border-gray-800">
      <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 mb-1">{label}</p>
      <p className="text-xl sm:text-2xl font-semibold tabular-nums break-words text-gray-900 dark:text-gray-100">
        {value}
      </p>
      <DeltaBadge deltaPct={kpi.deltaPct} hasValue={kpi.value > 0} comparisonLabel={comparisonLabel} />
    </div>
  )
}

// "Resumen de hoy" — la sección más importante visualmente. 5 KPIs
// comerciales, cada uno con su comparación contra el período anterior.
export default function KpiGrid({
  kpis,
  period,
}: {
  kpis: DashboardKpis
  period: DashboardPeriod
}) {
  const comparisonLabel = DASHBOARD_COMPARISON_LABEL[period]
  return (
    <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
      {CARDS.map((card) => (
        <KpiCard
          key={card.key}
          label={card.label}
          kpi={kpis[card.key]}
          format={card.format}
          comparisonLabel={comparisonLabel}
        />
      ))}
    </div>
  )
}
