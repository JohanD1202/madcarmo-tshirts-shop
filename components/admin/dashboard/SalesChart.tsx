import { DASHBOARD_PERIOD_LABELS, type DashboardPeriod } from '@/lib/dashboard/dashboard_period'
import type { SalesPoint } from '@/lib/dashboard/dashboard_sales_series'

const currencyFmt = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0,
})
const compactFmt = new Intl.NumberFormat('es-CO', {
  notation: 'compact',
  maximumFractionDigits: 1,
})

const VIEW_W = 640
const VIEW_H = 200
const PAD_X = 8
const PAD_TOP = 12
const PAD_BOTTOM = 8

// Gráfica de rendimiento COMERCIAL del período (facturación por cubo de
// tiempo). SVG estático, sin librería nueva — mismo enfoque que
// AnalyticsTimeSeriesChart, pero con objetivo distinto (Analytics mide
// comportamiento de usuario; esto mide ventas). Theme-aware vía
// currentColor.
export default function SalesChart({
  series,
  period,
}: {
  series: SalesPoint[]
  period: DashboardPeriod
}) {
  const totalRevenue = series.reduce((acc, p) => acc + p.revenue, 0)
  const totalOrders = series.reduce((acc, p) => acc + p.orders, 0)

  if (totalRevenue === 0) {
    return (
      <div className="text-sm text-gray-400 dark:text-gray-500 py-10 text-center">
        Aún no hay ventas en este período.
      </div>
    )
  }

  const values = series.map((p) => p.revenue)
  const max = Math.max(1, ...values)
  const n = values.length
  const innerW = VIEW_W - 2 * PAD_X
  const innerH = VIEW_H - PAD_TOP - PAD_BOTTOM

  const x = (i: number) => (n <= 1 ? VIEW_W / 2 : PAD_X + (i / (n - 1)) * innerW)
  const y = (v: number) => PAD_TOP + innerH - (v / max) * innerH

  const linePoints = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  const areaPoints = `${PAD_X},${(PAD_TOP + innerH).toFixed(1)} ${linePoints} ${(VIEW_W - PAD_X).toFixed(1)},${(
    PAD_TOP + innerH
  ).toFixed(1)}`

  const peak = series.reduce((best, p) => (p.revenue > best.revenue ? p : best), series[0])

  const axisLabels =
    n <= 1
      ? [series[0]?.label ?? '']
      : [series[0].label, series[Math.floor((n - 1) / 2)].label, series[n - 1].label]

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1 mb-4">
        <div>
          <p className="text-xs text-gray-500 dark:text-gray-400">Facturación · {DASHBOARD_PERIOD_LABELS[period]}</p>
          <p className="text-2xl font-semibold tabular-nums text-gray-900 dark:text-gray-100">
            {currencyFmt.format(totalRevenue)}
          </p>
        </div>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          {totalOrders.toLocaleString('es-CO')} {totalOrders === 1 ? 'pedido' : 'pedidos'} · pico{' '}
          {currencyFmt.format(peak.revenue)} ({peak.label})
        </p>
      </div>

      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`Facturación por ${series.length} periodos. Total ${currencyFmt.format(totalRevenue)}.`}
        className="w-full h-40 sm:h-48 text-gray-900 dark:text-gray-100"
      >
        <line
          x1={PAD_X}
          y1={PAD_TOP + innerH}
          x2={VIEW_W - PAD_X}
          y2={PAD_TOP + innerH}
          className="stroke-gray-200 dark:stroke-gray-700"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
        />
        <polygon points={areaPoints} fill="currentColor" fillOpacity="0.08" />
        {n > 1 && (
          <polyline
            points={linePoints}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        )}
        {n === 1 && <circle cx={VIEW_W / 2} cy={y(values[0])} r="3" fill="currentColor" />}
      </svg>

      <div className="flex justify-between text-[11px] text-gray-400 dark:text-gray-500 mt-1.5">
        {axisLabels.map((label, i) => (
          <span key={`${label}-${i}`}>{label}</span>
        ))}
      </div>
      <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-1">Máximo del eje: {compactFmt.format(max)}</p>
    </div>
  )
}
