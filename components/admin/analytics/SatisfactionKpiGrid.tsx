import { formatNps, type NpsStats } from '@/lib/surveys/survey_constants'

const numberFmt = new Intl.NumberFormat('es-CO')

// Mismas cards que AnalyticsKpiGrid / SearchConsoleKpiGrid (Dashboard). Todos
// los valores llegan ya calculados desde el servicio (computeNpsStats); acá
// no se hace ninguna operación.
export default function SatisfactionKpiGrid({ stats }: { stats: NpsStats }) {
  const cards: { label: string; value: string; hint?: string }[] = [
    { label: 'Total de respuestas', value: numberFmt.format(stats.total) },
    { label: 'NPS', value: formatNps(stats.nps), hint: '% promotores − % detractores' },
    { label: 'Promotores', value: numberFmt.format(stats.promoters), hint: `${stats.promoterPct}% · NPS 9-10` },
    { label: 'Pasivos', value: numberFmt.format(stats.passives), hint: `${stats.passivePct}% · NPS 7-8` },
    { label: 'Detractores', value: numberFmt.format(stats.detractors), hint: `${stats.detractorPct}% · NPS 0-6` },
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
