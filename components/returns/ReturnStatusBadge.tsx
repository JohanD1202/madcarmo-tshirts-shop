import { RETURN_STATUS_LABELS, RETURN_STATUS_BADGE_CLASSES } from '@/lib/returns/return_constants'
import type { ReturnStatus } from '@/types/database'

// Mismo lenguaje visual que OrderStatusBadge / PqrsfStatusBadge (píldora
// redonda, colores por estado desde una única tabla en return_constants.ts).
export function ReturnStatusBadge({ status }: { status: ReturnStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${RETURN_STATUS_BADGE_CLASSES[status]}`}
    >
      {RETURN_STATUS_LABELS[status]}
    </span>
  )
}
