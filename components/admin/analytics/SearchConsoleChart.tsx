import type { SearchConsoleTimePoint } from '@/lib/services/admin_search_console_service'

const numberFmt = new Intl.NumberFormat('es-CO')

// 'YYYY-MM-DD' -> 'DD/MM'
function shortDate(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
}

const VIEW_W = 320
const VIEW_H = 90
const PAD = 6

// SVG estático sin librería de charts — mismo lenguaje visual que el
// MiniChart de AnalyticsTimeSeriesChart, copiado a propósito para no acoplar
// ni modificar ese componente (la regla de la fase: NO ROMPER > REUTILIZAR).
function MiniChart({ label, values, peakLabel }: { label: string; values: number[]; peakLabel: string }) {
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
          <circle
            cx={VIEW_W / 2}
            cy={VIEW_H - PAD - (values[0] / max) * (VIEW_H - 2 * PAD)}
            r="2"
            fill="currentColor"
          />
        )}
      </svg>
    </div>
  )
}

export default function SearchConsoleChart({ series }: { series: SearchConsoleTimePoint[] }) {
  if (series.length === 0) {
    return (
      <section className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-6">
        <h3 className="text-lg font-semibold mb-1">Evolución diaria</h3>
        <p className="text-sm text-gray-400 dark:text-gray-500">Sin datos diarios para este período.</p>
      </section>
    )
  }

  const clicks = series.map((p) => p.clicks)
  const impressions = series.map((p) => p.impressions)
  const first = shortDate(series[0].date)
  const last = shortDate(series[series.length - 1].date)

  return (
    <section className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-6">
      <div className="flex items-baseline justify-between gap-3 mb-4">
        <h3 className="text-lg font-semibold">Evolución diaria</h3>
        <span className="text-xs text-gray-400 dark:text-gray-500">
          {first} – {last}
        </span>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <MiniChart label="Clics" values={clicks} peakLabel={numberFmt.format(Math.max(0, ...clicks))} />
        <MiniChart
          label="Impresiones"
          values={impressions}
          peakLabel={numberFmt.format(Math.max(0, ...impressions))}
        />
      </div>
    </section>
  )
}
