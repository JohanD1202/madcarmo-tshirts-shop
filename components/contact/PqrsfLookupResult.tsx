import type { PublicPqrsfLookup } from '@/types/database'
import { formatOrderDate, formatOrderTime } from '@/lib/utils/format_date'
import { businessDaysElapsed } from '@/lib/utils/business_days'
import { PQRSF_CASE_TYPE_LABELS } from '@/lib/pqrsf/pqrsf_constants'
import { PqrsfStatusBadge } from '@/components/admin/PqrsfStatusBadge'
import PqrsfDeadlineBadge from '@/components/pqrsf/PqrsfDeadlineBadge'
import DownloadPqrsfPdfButton from './DownloadPqrsfPdfButton'

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs text-gray-400 dark:text-gray-500">{label}</p>
      <p className="mt-0.5 text-sm break-words whitespace-pre-line">{value ?? '—'}</p>
    </div>
  )
}

// Resultado de la consulta pública (FASE 10). Recibe EXACTAMENTE el whitelist
// que devolvió la Server Action (PublicPqrsfLookup) — ninguna consulta ni
// dato adicional. "Días hábiles transcurridos" se calcula desde created_at
// con businessDaysElapsed (lunes-viernes; preparado para festivos).
export default function PqrsfLookupResult({ pqrsf }: { pqrsf: PublicPqrsfLookup }) {
  const createdLabel = `${formatOrderDate(pqrsf.created_at)} ${formatOrderTime(pqrsf.created_at)}`
  const updatedLabel = `${formatOrderDate(pqrsf.updated_at)} ${formatOrderTime(pqrsf.updated_at)}`
  const businessDays = businessDaysElapsed(pqrsf.created_at)

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900">
      <div className="mb-4 flex items-start justify-between gap-3">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
          Información de la PQRSF
        </h3>
        <DownloadPqrsfPdfButton pqrsf={pqrsf} />
      </div>

      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Número de radicado" value={pqrsf.radicado} />
          <div>
            <p className="text-xs text-gray-400 dark:text-gray-500">Estado actual</p>
            <div className="mt-1">
              <PqrsfStatusBadge status={pqrsf.status} />
            </div>
          </div>
        </div>

        <Field label="Tipo de caso" value={PQRSF_CASE_TYPE_LABELS[pqrsf.case_type] ?? pqrsf.case_type} />
        <Field label="Motivo" value={pqrsf.reason} />
        <Field label="Asunto" value={pqrsf.subject} />
        <Field label="Detalles" value={pqrsf.details} />

        <div className="grid grid-cols-2 gap-3">
          <Field label="Fecha de creación" value={createdLabel} />
          <Field label="Última actualización" value={updatedLabel} />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Días hábiles transcurridos" value={String(businessDays)} />
          <div>
            <p className="text-xs text-gray-400 dark:text-gray-500">Plazo máximo</p>
            <div className="mt-0.5">
              <PqrsfDeadlineBadge createdAt={pqrsf.created_at} variant="inline" />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
