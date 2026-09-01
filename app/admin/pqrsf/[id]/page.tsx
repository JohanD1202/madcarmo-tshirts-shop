import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { getAdminPqrsfDetail } from '@/lib/services/pqrsf_service'
import { sanitizeReturnTo } from '@/lib/utils/return_to'
import { formatOrderDate, formatOrderTime } from '@/lib/utils/format_date'
import { PQRSF_CASE_TYPE_LABELS, PQRSF_STATUS_LABELS } from '@/lib/pqrsf/pqrsf_constants'
import PqrsfStatusManager from '@/components/admin/PqrsfStatusManager'
import PqrsfReplyActions from '@/components/admin/PqrsfReplyActions'
import DownloadPqrsfPdfButton from '@/components/admin/DownloadPqrsfPdfButton'
import PqrsfDeadlineBadge from '@/components/pqrsf/PqrsfDeadlineBadge'

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-6">
      <h2 className="text-sm font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-4">{title}</h2>
      {children}
    </div>
  )
}

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs text-gray-400 dark:text-gray-500">{label}</p>
      <p className="text-sm mt-0.5 break-words whitespace-pre-line">{value ?? '—'}</p>
    </div>
  )
}

export default async function AdminPqrsfDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ from?: string }>
}) {
  const { id } = await params
  const sp = await searchParams
  const returnTo = sanitizeReturnTo(sp.from, '/admin/pqrsf')

  const pqrsf = await getAdminPqrsfDetail(id)
  if (!pqrsf) notFound()

  const documentLine = [pqrsf.document_type, pqrsf.document_number].filter(Boolean).join(' ')

  return (
    <div className="max-w-4xl flex flex-col gap-6">
      <div>
        <Link
          href={returnTo}
          className="inline-flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-gray-100 transition mb-4"
        >
          <ArrowLeft size={14} />
          Volver a la lista
        </Link>

        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-2xl font-semibold">PQRSF {pqrsf.radicado}</h1>
            <p className="text-sm text-gray-700 dark:text-gray-300 mt-1">
              {formatOrderDate(pqrsf.created_at)} · {formatOrderTime(pqrsf.created_at)}
            </p>
          </div>
          <DownloadPqrsfPdfButton pqrsf={pqrsf} />
        </div>
      </div>

      <Section title="Gestión">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Field label="Número de radicado" value={pqrsf.radicado} />
          <Field
            label="Fecha"
            value={`${formatOrderDate(pqrsf.created_at)} ${formatOrderTime(pqrsf.created_at)}`}
          />
          <div>
            <p className="text-xs text-gray-400 dark:text-gray-500 mb-1">Plazo máximo</p>
            <PqrsfDeadlineBadge createdAt={pqrsf.created_at} status={pqrsf.status} />
          </div>
          <div>
            <p className="text-xs text-gray-400 dark:text-gray-500 mb-1">Estado</p>
            <PqrsfStatusManager pqrsfId={pqrsf.id} radicado={pqrsf.radicado} status={pqrsf.status} />
          </div>
        </div>

        <div className="mt-4 pt-4 border-t dark:border-gray-800">
          <p className="text-xs text-gray-400 dark:text-gray-500 mb-2">Responder</p>
          <PqrsfReplyActions
            pqrsfId={pqrsf.id}
            email={pqrsf.email}
            phone={pqrsf.phone}
            radicado={pqrsf.radicado}
            subject={pqrsf.subject}
            status={pqrsf.status}
          />
        </div>
      </Section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Section title="Datos del solicitante">
          <div className="flex flex-col gap-3">
            <Field label="Cliente" value={pqrsf.full_name} />
            <Field label="Documento" value={documentLine || null} />
            <Field label="Correo" value={pqrsf.email} />
            <Field label="Teléfono" value={pqrsf.phone} />
            <Field label="Cuenta" value={pqrsf.profile_id ? 'Usuario con cuenta' : 'Sin cuenta (invitado)'} />
          </div>
        </Section>

        <Section title="Caso">
          <div className="flex flex-col gap-3">
            <Field label="Tipo de caso" value={PQRSF_CASE_TYPE_LABELS[pqrsf.case_type]} />
            <Field label="Motivo" value={pqrsf.reason} />
            <Field label="Asunto" value={pqrsf.subject} />
          </div>
        </Section>
      </div>

      <Section title="Detalles">
        <p className="text-sm text-gray-700 dark:text-gray-300 whitespace-pre-line leading-relaxed">
          {pqrsf.details}
        </p>
      </Section>

      {pqrsf.response_message && (
        <Section title="Respuesta al cliente">
          <p className="text-sm text-gray-700 dark:text-gray-300 whitespace-pre-line leading-relaxed">
            {pqrsf.response_message}
          </p>
          <p className="mt-3 text-xs text-gray-400 dark:text-gray-500">
            {pqrsf.responded_at
              ? `Enviada el ${formatOrderDate(pqrsf.responded_at)} ${formatOrderTime(pqrsf.responded_at)}`
              : 'Respuesta registrada'}
            {pqrsf.responded_by ? ` · por ${pqrsf.responded_by}` : ''}
          </p>
        </Section>
      )}

      <Section title="Historial de estados">
        {pqrsf.history.length > 0 ? (
          <ol className="flex flex-col gap-3">
            {pqrsf.history.map((entry) => (
              <li key={entry.id} className="flex items-center gap-3 text-sm">
                <span className="text-xs text-gray-400 dark:text-gray-500 w-40 shrink-0">
                  {formatOrderDate(entry.created_at)} {formatOrderTime(entry.created_at)}
                </span>
                <span>
                  {entry.previous_status
                    ? `${PQRSF_STATUS_LABELS[entry.previous_status]} → ${PQRSF_STATUS_LABELS[entry.status]}`
                    : PQRSF_STATUS_LABELS[entry.status]}
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-gray-500 dark:text-gray-400">Sin cambios de estado registrados.</p>
        )}
      </Section>
    </div>
  )
}
