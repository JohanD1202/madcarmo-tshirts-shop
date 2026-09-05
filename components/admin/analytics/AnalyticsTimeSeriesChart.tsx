import type { AnalyticsTimePoint } from '@/lib/services/admin_analytics_service'

const numberFmt = new Intl.NumberFormat('es-CO')
const currencyFmt = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0,
})

// 'YYYYMMDD' -> 'DD/MM'
function shortDate(yyyymmdd: string): string {
  return `${yyyymmdd.slice(6, 8)}/${yyyymmdd.slice(4, 6)}`
}

const VIEW_W = 320
const VIEW_H = 90
const PAD = 6

// SVG estático (sin librería de charts, sin interactividad) — una línea
// por métrica, cada una con su propia escala Y para que se lean bien pese
// a órdenes de magnitud distintos (usuarios ~cientos, compras ~decenas,
// ingresos ~millones COP).
function MiniChart({
  label,
  values,
  peakLabel,
}: {
  label: string
  values: number[]
  peakLabel: string
}) {
  const max = Math.max(1, ...values)
  const n = values.length
  const points = values
    .map((v, i) => {
      const x = n <= 1 ? VIEW_W / 2 : PAD + (i / (n - 1)) * (VIEW_W - 2 * PAD)
      const y = VIEW_H - PAD - (v / max) * (VIEW_H - 2 * PAD)
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')

  return (
    <div className="min-w-0">
      <p className="text-sm font-medium">{label}</p>
      <p className="text-xs text-gray-400 dark:text-gray-500 mb-2">Pico: {peakLabel}</p>
      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`Evolución diaria de ${label}`}
        className="w-full h-24 text-black dark:text-white"
      >
        <line
          x1={PAD}
          y1={VIEW_H - PAD}
          x2={VIEW_W - PAD}
          y2={VIEW_H - PAD}
          className="stroke-gray-200 dark:stroke-gray-700"
          strokeWidth="1"
        />
        {n > 1 && (
          <polyline
            points={points}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        )}
        {n === 1 && (
          <circle cx={VIEW_W / 2} cy={VIEW_H - PAD - (values[0] / max) * (VIEW_H - 2 * PAD)} r="2" fill="currentColor" />
        )}
      </svg>
    </div>
  )
}

export default function AnalyticsTimeSeriesChart({ series }: { series: AnalyticsTimePoint[] }) {
  if (series.length === 0) {
    return (
      <section className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-6">
        <h2 className="text-lg font-semibold mb-1">Evolución diaria</h2>
        <p className="text-sm text-gray-400 dark:text-gray-500">Sin datos diarios para este período.</p>
      </section>
    )
  }

  const users = series.map((p) => p.users)
  const purchases = series.map((p) => p.purchases)
  const revenue = series.map((p) => p.revenue)
  const first = shortDate(series[0].date)
  const last = shortDate(series[series.length - 1].date)

  return (
    <section className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-6">
      <div className="flex items-baseline justify-between gap-3 mb-4">
        <h2 className="text-lg font-semibold">Evolución diaria</h2>
        <span className="text-xs text-gray-400 dark:text-gray-500">
          {first} – {last}
        </span>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <MiniChart label="Usuarios" values={users} peakLabel={numberFmt.format(Math.max(0, ...users))} />
        <MiniChart label="Compras" values={purchases} peakLabel={numberFmt.format(Math.max(0, ...purchases))} />
        <MiniChart label="Ingresos" values={revenue} peakLabel={currencyFmt.format(Math.max(0, ...revenue))} />
      </div>
    </section>
  )
}
