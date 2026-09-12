import Link from 'next/link'
import { AlertTriangle, ArrowRight, CheckCircle2, CircleAlert, Info } from 'lucide-react'
import type { AlertSeverity, DashboardAlert } from '@/lib/dashboard/dashboard_alerts'

const SEVERITY: Record<
  AlertSeverity,
  { icon: typeof Info; dot: string; text: string; word: string }
> = {
  critical: {
    icon: CircleAlert,
    dot: 'bg-red-500',
    text: 'text-red-700 dark:text-red-400',
    word: 'Crítico',
  },
  warning: {
    icon: AlertTriangle,
    dot: 'bg-amber-500',
    text: 'text-amber-700 dark:text-amber-400',
    word: 'Atención',
  },
  info: {
    icon: Info,
    dot: 'bg-yellow-400',
    text: 'text-yellow-700 dark:text-yellow-500',
    word: 'Aviso',
  },
}

// "Requiere atención" — solo situaciones reales que necesitan acción. Si no
// hay ninguna, se muestra en positivo.
export default function AttentionPanel({ alerts }: { alerts: DashboardAlert[] }) {
  if (alerts.length === 0) {
    return (
      <div className="flex items-center gap-3 py-4">
        <span className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 p-2 text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 size={18} aria-hidden="true" />
        </span>
        <div>
          <p className="text-sm font-medium text-gray-900 dark:text-gray-100">Todo está en orden</p>
          <p className="text-xs text-gray-500 dark:text-gray-400">No hay acciones pendientes.</p>
        </div>
      </div>
    )
  }

  return (
    <ul className="flex flex-col gap-2">
      {alerts.map((alert) => {
        const cfg = SEVERITY[alert.severity]
        const Icon = cfg.icon
        return (
          <li key={alert.id}>
            <Link
              href={alert.href}
              className="group flex items-center gap-3 rounded-xl border border-gray-200 dark:border-gray-800 px-3 py-2.5 hover:bg-gray-50 dark:hover:bg-gray-800/60 transition"
            >
              <span className={`shrink-0 h-2 w-2 rounded-full ${cfg.dot}`} aria-hidden="true" />
              <Icon size={15} className={`shrink-0 ${cfg.text}`} aria-hidden="true" />
              <span className="min-w-0 flex-1 text-sm text-gray-800 dark:text-gray-200">
                <span className="sr-only">{cfg.word}: </span>
                {alert.label}
              </span>
              <ArrowRight
                size={15}
                className="shrink-0 text-gray-400 group-hover:text-gray-700 dark:group-hover:text-gray-200 transition"
                aria-hidden="true"
              />
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
