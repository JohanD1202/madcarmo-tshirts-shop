import { PQRSF_STATUS_LABELS, PQRSF_STATUS_BADGE_CLASSES } from '@/lib/pqrsf/pqrsf_constants'
import type { PqrsfStatus } from '@/types/database'

// Mismo lenguaje visual que OrderStatusBadge (píldora redonda, colores por
// estado desde una única tabla en lib/pqrsf/pqrsf_constants.ts).
export function PqrsfStatusBadge({ status }: { status: PqrsfStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${PQRSF_STATUS_BADGE_CLASSES[status]}`}
    >
      {PQRSF_STATUS_LABELS[status]}
    </span>
  )
}
