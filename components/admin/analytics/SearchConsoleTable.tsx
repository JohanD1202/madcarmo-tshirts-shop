import type { SearchConsoleRow } from '@/lib/services/admin_search_console_service'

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

// Tabla genérica de Search Console — reutiliza el patrón visual de
// AnalyticsTopProductsTable (tabla en desktop, cards en móvil) sin
// modificarlo. Sirve para "Principales búsquedas", "Principales páginas" y
// "Dispositivos": todas tienen la misma forma (etiqueta + 4 métricas). Las
// filas ya vienen ordenadas por clics DESC desde el servicio; no hay orden
// interactivo (primera versión).
export default function SearchConsoleTable({
  title,
  hint,
  labelHeader,
  rows,
  monoLabel = false,
  emptyText = 'Sin datos para este período.',
}: {
  title: string
  hint?: string
  labelHeader: string
  rows: SearchConsoleRow[]
  monoLabel?: boolean
  emptyText?: string
}) {
  return (
    <section>
      <h3 className="text-lg font-semibold mb-1">{title}</h3>
      {hint && <p className="text-xs text-gray-400 dark:text-gray-500 mb-4">{hint}</p>}

      {rows.length === 0 ? (
        <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 px-6 py-12 text-center text-gray-400 dark:text-gray-500">
          {emptyText}
        </div>
      ) : (
        <>
          {/* Tabla — desktop */}
          <div className="hidden md:block bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b dark:border-gray-800 bg-gray-50 dark:bg-gray-800">
                <tr>
                  <th className="text-left px-6 py-4 font-medium text-gray-500 dark:text-gray-400">
                    {labelHeader}
                  </th>
                  <th className="text-right px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Clics</th>
                  <th className="text-right px-6 py-4 font-medium text-gray-500 dark:text-gray-400">
                    Impresiones
                  </th>
                  <th className="text-right px-6 py-4 font-medium text-gray-500 dark:text-gray-400">CTR</th>
                  <th className="text-right px-6 py-4 font-medium text-gray-500 dark:text-gray-400">Posición</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.key} className="border-b dark:border-gray-800 last:border-0">
                    <td
                      className={`px-6 py-4 ${
                        monoLabel ? 'font-mono text-xs text-gray-500 dark:text-gray-400 break-all' : ''
                      }`}
                    >
                      {row.label || '—'}
                    </td>
                    <td className="px-6 py-4 text-right tabular-nums">{numberFmt.format(row.clicks)}</td>
                    <td className="px-6 py-4 text-right tabular-nums">{numberFmt.format(row.impressions)}</td>
                    <td className="px-6 py-4 text-right tabular-nums">{percentFmt.format(row.ctr)}</td>
                    <td className="px-6 py-4 text-right tabular-nums">{positionFmt.format(row.position)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Cards — mobile/tablet */}
          <div className="md:hidden flex flex-col gap-3">
            {rows.map((row) => (
              <div
                key={row.key}
                className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-4"
              >
                <p className={`mb-3 ${monoLabel ? 'font-mono text-xs text-gray-500 dark:text-gray-400 break-all' : 'font-medium'}`}>
                  {row.label || '—'}
                </p>
                <div className="grid grid-cols-4 gap-2 text-sm">
                  <div>
                    <p className="text-xs text-gray-400 dark:text-gray-500">Clics</p>
                    <p className="tabular-nums">{numberFmt.format(row.clicks)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-400 dark:text-gray-500">Impres.</p>
                    <p className="tabular-nums">{numberFmt.format(row.impressions)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-400 dark:text-gray-500">CTR</p>
                    <p className="tabular-nums">{percentFmt.format(row.ctr)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-400 dark:text-gray-500">Pos.</p>
                    <p className="tabular-nums">{positionFmt.format(row.position)}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  )
}
