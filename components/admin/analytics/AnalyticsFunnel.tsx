import type { AnalyticsFunnelStep } from '@/lib/services/admin_analytics_service'

const numberFmt = new Intl.NumberFormat('es-CO')

function pct(current: number, previous: number): string {
  if (previous <= 0) return '—'
  return `${((current / previous) * 100).toFixed(1)}%`
}

// Embudo de compra: view_item → add_to_cart → begin_checkout → purchase.
// Se muestran SEPARADOS el recuento de eventos y el de usuarios, y el %
// es SIEMPRE respecto al paso anterior (paso a paso), nunca una
// "conversión" de punta a punta.
export default function AnalyticsFunnel({ steps }: { steps: AnalyticsFunnelStep[] }) {
  const maxEvents = Math.max(1, ...steps.map((s) => s.events))

  return (
    <section className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-6">
      <h2 className="text-lg font-semibold mb-1">Embudo de compra</h2>
      <p className="text-xs text-gray-400 dark:text-gray-500 mb-6">
        El porcentaje es respecto al paso anterior, no una conversión de usuario de principio a fin.
        El recuento de <strong>eventos</strong> y el de <strong>usuarios</strong> son métricas
        distintas.
      </p>

      <div className="flex flex-col gap-4">
        {steps.map((step, index) => {
          const previous = index === 0 ? null : steps[index - 1]
          const widthPct = Math.max(2, (step.events / maxEvents) * 100)
          return (
            <div key={step.key}>
              <div className="flex items-baseline justify-between gap-3 mb-1.5">
                <span className="text-sm font-medium">
                  {index + 1}. {step.label}
                </span>
                <span className="text-xs text-gray-500 dark:text-gray-400">
                  {previous
                    ? `${pct(step.events, previous.events)} eventos · ${pct(
                        step.users,
                        previous.users
                      )} usuarios vs. paso anterior`
                    : 'paso inicial'}
                </span>
              </div>
              <div className="h-8 w-full rounded-lg bg-gray-100 dark:bg-gray-800 overflow-hidden">
                <div
                  className="h-full rounded-lg bg-black dark:bg-white transition-all"
                  style={{ width: `${widthPct}%` }}
                />
              </div>
              <div className="mt-1 flex gap-4 text-sm">
                <span className="tabular-nums">
                  <span className="text-gray-400 dark:text-gray-500">Eventos: </span>
                  {numberFmt.format(step.events)}
                </span>
                <span className="tabular-nums">
                  <span className="text-gray-400 dark:text-gray-500">Usuarios: </span>
                  {numberFmt.format(step.users)}
                </span>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
