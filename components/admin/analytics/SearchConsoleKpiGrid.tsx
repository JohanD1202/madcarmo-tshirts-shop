import type { SearchConsoleKpis } from '@/lib/services/admin_search_console_service'

const numberFmt = new Intl.NumberFormat('es-CO')
const percentFmt = new Intl.NumberFormat('es-CO', {
  style: 'percent',
  minimumFractionDigits: 1,
  maximumFractionDigits: 2,
})
const positionFmt = new Intl.NumberFormat('es-CO', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})

// Mismas cards que AnalyticsKpiGrid — los valores vienen de Search Console
// ya agregados; no se calcula nada aquí. `ctr` llega como fracción 0..1.
export default function SearchConsoleKpiGrid({ kpis }: { kpis: SearchConsoleKpis }) {
  const cards: { label: string; value: string; hint?: string }[] = [
    { label: 'Clics totales', value: numberFmt.format(kpis.clicks), hint: 'desde Google Search' },
    { label: 'Impresiones', value: numberFmt.format(kpis.impressions), hint: 'apariciones en Google' },
    { label: 'CTR medio', value: percentFmt.format(kpis.ctr), hint: 'clics / impresiones' },
    { label: 'Posición media', value: positionFmt.format(kpis.position), hint: '1 = arriba del todo' },
  ]

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
      {cards.map((card) => (
        <div
          key={card.label}
          className="bg-white dark:bg-gray-900 rounded-2xl p-6 border dark:border-gray-800"
        >
          <p className="text-sm text-gray-500 dark:text-gray-400 mb-1">{card.label}</p>
          <p className="text-3xl font-semibold tabular-nums break-words">{card.value}</p>
          {card.hint && (
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{card.hint}</p>
          )}
        </div>
      ))}
    </div>
  )
}
