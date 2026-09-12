import Link from 'next/link'
import { ArrowRight, PartyPopper } from 'lucide-react'
import { DASHBOARD_COMPARISON_LABEL, type DashboardPeriod } from '@/lib/dashboard/dashboard_period'
import type { ActiveCampaignSummary } from '@/lib/dashboard/dashboard_campaign'
import DeltaBadge from './DeltaBadge'

const currencyFmt = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0,
})

// Campaña activa — resumen de la campaña vigente (getActiveCampaign) con sus
// ventas del período. No administra campañas.
export default function ActiveCampaignCard({
  summary,
  period,
}: {
  summary: ActiveCampaignSummary | null
  period: DashboardPeriod
}) {
  if (!summary) {
    return (
      <div className="flex flex-col items-start gap-2 py-2">
        <p className="text-sm text-gray-500 dark:text-gray-400">No hay campañas activas.</p>
        <Link
          href="/admin/campanas"
          className="inline-flex items-center gap-1 text-xs font-medium text-gray-600 dark:text-gray-300 hover:text-black dark:hover:text-white transition"
        >
          Ver campañas <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <span className="rounded-lg bg-gray-100 dark:bg-gray-800 p-2 text-gray-700 dark:text-gray-200">
          <PartyPopper size={16} aria-hidden="true" />
        </span>
        <div>
          <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">{summary.name}</p>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {summary.campaignTypeLabel}
            {summary.daysRemaining !== null &&
              ` · ${
                summary.daysRemaining === 0
                  ? 'termina hoy'
                  : `${summary.daysRemaining} ${summary.daysRemaining === 1 ? 'día restante' : 'días restantes'}`
              }`}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl border border-gray-200 dark:border-gray-800 p-3">
          <p className="text-xs text-gray-500 dark:text-gray-400">Ventas generadas</p>
          <p className="text-lg font-semibold tabular-nums text-gray-900 dark:text-gray-100">
            {currencyFmt.format(summary.revenue)}
          </p>
          <DeltaBadge
            deltaPct={summary.deltaPct}
            hasValue={summary.revenue > 0}
            comparisonLabel={DASHBOARD_COMPARISON_LABEL[period]}
          />
        </div>
        <div className="rounded-xl border border-gray-200 dark:border-gray-800 p-3">
          <p className="text-xs text-gray-500 dark:text-gray-400">Pedidos</p>
          <p className="text-lg font-semibold tabular-nums text-gray-900 dark:text-gray-100">
            {summary.orders.toLocaleString('es-CO')}
          </p>
        </div>
      </div>

      <Link
        href="/admin/campanas"
        className="inline-flex items-center gap-1 text-xs font-medium text-gray-600 dark:text-gray-300 hover:text-black dark:hover:text-white transition"
      >
        Ver campaña <ArrowRight size={14} aria-hidden="true" />
      </Link>
    </div>
  )
}
