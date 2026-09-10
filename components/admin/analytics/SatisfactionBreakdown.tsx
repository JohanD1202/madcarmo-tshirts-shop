import {
  formatNps,
  NPS_INTERPRETATION_DISCLAIMER,
  type DistributionRow,
} from '@/lib/surveys/survey_constants'
import type { SatisfactionDashboard } from '@/lib/services/satisfaction_survey_service'

const dateFmt = new Intl.DateTimeFormat('es-CO', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
})

// Lista de barras horizontales (etiqueta + % + conteo). El ancho de la barra
// es relativo al % más alto de la lista, para que la comparación visual sea
// clara aunque ningún valor llegue al 100 %.
function BarList({ title, hint, rows }: { title: string; hint?: string; rows: DistributionRow[] }) {
  const maxPct = Math.max(1, ...rows.map((row) => row.pct))
  return (
    <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-6">
      <h3 className="text-sm font-semibold">{title}</h3>
      {hint && <p className="mt-0.5 text-xs text-gray-400 dark:text-gray-500">{hint}</p>}
      <ul className="mt-4 flex flex-col gap-3">
        {rows.map((row) => (
          <li key={row.value}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="text-gray-700 dark:text-gray-300">{row.label}</span>
              <span className="shrink-0 tabular-nums text-gray-500 dark:text-gray-400">
                {row.pct}% · {row.count}
              </span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
              <div
                className="h-full rounded-full bg-black dark:bg-white"
                style={{ width: `${(row.pct / maxPct) * 100}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

// Interpretación dinámica del NPS + distribuciones de P1/P2 + comentarios
// recientes. Todo llega ya resuelto desde getSatisfactionSurveyDashboard.
export default function SatisfactionBreakdown({ data }: { data: SatisfactionDashboard }) {
  const npsText = formatNps(data.stats.nps)

  return (
    <div className="flex flex-col gap-8">
      {data.interpretation && (
        <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-6">
          <p className="text-2xl font-semibold tabular-nums">NPS: {npsText}</p>
          <p className="mt-2 font-medium">{data.interpretation.headline}</p>
          <p className="mt-1 text-sm leading-relaxed text-gray-600 dark:text-gray-400">
            {data.interpretation.detail}
          </p>
          <p className="mt-3 text-xs text-gray-400 dark:text-gray-500">
            {NPS_INTERPRETATION_DISCLAIMER}
          </p>
        </div>
      )}

      <div className="grid gap-8 md:grid-cols-2">
        <BarList
          title="¿Qué está motivando las compras?"
          hint="% de respuestas que eligieron cada opción (se puede elegir varias)."
          rows={data.motivations}
        />
        <BarList
          title="¿Encontraron lo que buscaban?"
          hint="Distribución de respuestas."
          rows={data.searchResults}
        />
      </div>

      <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-6">
        <h3 className="text-sm font-semibold">Comentarios recientes</h3>
        <p className="mt-0.5 text-xs text-gray-400 dark:text-gray-500">
          Últimos comentarios escritos en el período. No se muestra ningún dato de contacto.
        </p>
        {data.comments.length === 0 ? (
          <p className="mt-4 text-sm text-gray-400 dark:text-gray-500">
            Todavía no hay comentarios escritos en este período.
          </p>
        ) : (
          <ul className="mt-3 flex flex-col divide-y dark:divide-gray-800">
            {data.comments.map((comment, index) => (
              <li key={index} className="py-3 first:pt-0 last:pb-0">
                <p className="whitespace-pre-line break-words text-sm text-gray-700 dark:text-gray-300">
                  {comment.message}
                </p>
                <p className="mt-1 text-xs text-gray-400 dark:text-gray-500">
                  {dateFmt.format(new Date(comment.createdAt))}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
