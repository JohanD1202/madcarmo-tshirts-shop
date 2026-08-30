import { formatOrderDate, formatOrderTime } from '@/lib/utils/format_date'
import { getPqrsfDeadlineInfo, type PqrsfDeadlineLevel } from '@/lib/pqrsf/pqrsf_deadline'

// Semáforo del plazo máximo de una PQRSF. Presentacional y puro: recibe el
// created_at (fuente de verdad del servidor) y DERIVA el nivel/color del
// tiempo restante — nunca lee un color guardado. Se usa igual en el card del
// Panel Admin, el detalle admin y la consulta pública.
//
// `now` es opcional: por defecto "ahora" (se recalcula en cada render del
// servidor / navegación). Se expone para tests deterministas.

const LEVEL_TEXT_CLASSES: Record<PqrsfDeadlineLevel, string> = {
  green: 'text-green-600 dark:text-green-400',
  orange: 'text-amber-600 dark:text-amber-400',
  red: 'text-red-600 dark:text-red-400',
  overdue: 'text-red-600 dark:text-red-400',
}

type PqrsfDeadlineBadgeProps = {
  createdAt: string
  now?: string
  // 'stacked' (por defecto): "Antes de:" + fecha debajo. 'inline': todo en
  // una línea, para espacios estrechos (card móvil).
  variant?: 'stacked' | 'inline'
}

export default function PqrsfDeadlineBadge({ createdAt, now, variant = 'stacked' }: PqrsfDeadlineBadgeProps) {
  const { deadlineISO, level, isOverdue } = getPqrsfDeadlineInfo(createdAt, now)
  const dateLabel = `${formatOrderDate(deadlineISO)} · ${formatOrderTime(deadlineISO)}`
  const colorClass = LEVEL_TEXT_CLASSES[level]

  if (variant === 'inline') {
    return (
      <span className={`text-sm font-medium ${colorClass}`}>
        Antes de: {dateLabel}
        {isOverdue && ' · Vencido'}
      </span>
    )
  }

  return (
    <span className="inline-flex flex-col">
      <span className="text-[11px] uppercase tracking-wide text-gray-400 dark:text-gray-500">Antes de:</span>
      <span className={`text-sm font-medium ${colorClass}`}>
        {dateLabel}
        {isOverdue && ' · Vencido'}
      </span>
    </span>
  )
}
