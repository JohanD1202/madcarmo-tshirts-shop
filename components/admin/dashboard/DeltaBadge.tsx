import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react'

// Variación de un KPI frente al período anterior. No comunica solo con
// color: siempre lleva icono + signo + el texto "vs. …".
//   · deltaPct null  -> "Nuevo" si hay valor actual; nada si todo es 0.
//   · deltaPct 0      -> "Sin cambios".
//   · deltaPct > 0    -> verde, flecha arriba.
//   · deltaPct < 0    -> rojo, flecha abajo.
export default function DeltaBadge({
  deltaPct,
  hasValue,
  comparisonLabel,
}: {
  deltaPct: number | null
  hasValue: boolean
  comparisonLabel: string
}) {
  if (deltaPct === null) {
    if (!hasValue) {
      return <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">Sin datos previos</p>
    }
    return (
      <p className="text-xs mt-1">
        <span className="font-medium text-emerald-600 dark:text-emerald-400">Nuevo</span>{' '}
        <span className="text-gray-400 dark:text-gray-500">· {comparisonLabel}</span>
      </p>
    )
  }

  const rounded = Math.round(deltaPct * 10) / 10
  const isFlat = rounded === 0
  const isUp = rounded > 0

  const Icon = isFlat ? Minus : isUp ? ArrowUpRight : ArrowDownRight
  const tone = isFlat
    ? 'text-gray-500 dark:text-gray-400'
    : isUp
      ? 'text-emerald-600 dark:text-emerald-400'
      : 'text-red-600 dark:text-red-400'

  const magnitude = Math.abs(rounded).toLocaleString('es-CO', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })
  const text = isFlat ? 'Sin cambios' : `${isUp ? '+' : '−'}${magnitude}%`
  const aria = isFlat
    ? `Sin cambios ${comparisonLabel}`
    : `${isUp ? 'Subió' : 'Bajó'} ${magnitude}% ${comparisonLabel}`

  return (
    <p className="text-xs mt-1 flex items-center gap-1 flex-wrap" aria-label={aria}>
      <span className={`inline-flex items-center gap-0.5 font-medium ${tone}`}>
        <Icon size={13} aria-hidden="true" />
        {text}
      </span>
      <span className="text-gray-400 dark:text-gray-500">· {comparisonLabel}</span>
    </p>
  )
}
