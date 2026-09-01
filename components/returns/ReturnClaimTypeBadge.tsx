import {
  RETURN_CLAIM_TYPE_LABELS,
  RETURN_CLAIM_TYPE_WINDOW_LABELS,
  returnClaimTypes,
} from '@/lib/returns/return_policy'
import type { ReturnClaimType } from '@/lib/returns/return_policy'
import type { ReturnReason } from '@/types/database'

// Píldora que identifica el régimen de una devolución — Retracto / Garantía —,
// mismo lenguaje visual que ReturnStatusBadge (y que el "Tipo de caso" de la
// consulta pública de PQRSF). El tipo NO se guarda: se deriva de los motivos
// de las líneas con `returnClaimTypes` (lógica centralizada en return_policy).
// Si la devolución mezcla líneas de retracto y de garantía, muestra ambas.
const CLAIM_TYPE_BADGE_CLASSES: Record<ReturnClaimType, string> = {
  retracto: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400',
  garantia: 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400',
}

export function ReturnClaimTypeBadge({ reasons }: { reasons: readonly ReturnReason[] }) {
  const types = returnClaimTypes(reasons)
  if (types.length === 0) return <span className="text-sm">—</span>

  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {types.map((type) => (
        <span
          key={type}
          title={RETURN_CLAIM_TYPE_WINDOW_LABELS[type]}
          className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${CLAIM_TYPE_BADGE_CLASSES[type]}`}
        >
          {RETURN_CLAIM_TYPE_LABELS[type]}
        </span>
      ))}
    </span>
  )
}
