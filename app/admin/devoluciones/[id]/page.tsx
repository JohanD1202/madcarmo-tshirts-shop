import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { getAdminReturnDetail } from '@/lib/services/return_service'
import { formatOrderDate, formatOrderTime } from '@/lib/utils/format_date'
import { formatMoney } from '@/lib/utils/format_money'
import { RETURN_STATUS_LABELS } from '@/lib/returns/return_constants'
import ReturnStatusManager from '@/components/admin/ReturnStatusManager'
import ReturnItemDetail from '@/components/returns/ReturnItemDetail'
import { ReturnClaimTypeBadge } from '@/components/returns/ReturnClaimTypeBadge'
import DownloadReturnPdfButton from '@/components/returns/DownloadReturnPdfButton'
import CopyReferenceButton from '@/components/ui/CopyReferenceButton'

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-6">
      <h2 className="text-sm font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-4">
        {title}
      </h2>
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

export default async function AdminReturnDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const ret = await getAdminReturnDetail(id)
  if (!ret) notFound()

  const itemsTotal = ret.items.reduce((sum, item) => sum + item.unit_price * item.quantity, 0)

  return (
    <div className="max-w-4xl flex flex-col gap-6">
      <div>
        <Link
          href="/admin/devoluciones"
          className="inline-flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-gray-100 transition mb-4"
        >
          <ArrowLeft size={14} />
          Volver a la lista
        </Link>

        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-2xl font-semibold inline-flex items-center gap-2">
              Devolución {ret.number}
              <CopyReferenceButton reference={ret.number} entityLabel="Número de devolución" />
            </h1>
            <p className="text-sm text-gray-700 dark:text-gray-300 mt-1">
              {formatOrderDate(ret.created_at)} · {formatOrderTime(ret.created_at)}
            </p>
          </div>
          <DownloadReturnPdfButton ret={ret} context="admin" />
        </div>
      </div>

      <Section title="Gestión">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <Field label="Número" value={ret.number} />
          <Field
            label="Tipo de solicitud"
            value={<ReturnClaimTypeBadge reasons={ret.items.map((item) => item.reason)} />}
          />
          <Field
            label="Pedido"
            value={
              ret.order_reference ? (
                <Link
                  href={`/admin/pedidos/${ret.order_id}`}
                  className="underline hover:text-black dark:hover:text-gray-100"
                >
                  {ret.order_reference}
                </Link>
              ) : (
                '—'
              )
            }
          />
          <Field
            label="Valor de los productos"
            value={<span className="font-bold">{formatMoney(itemsTotal)}</span>}
          />
          <Field
            label="Guía de recogida"
            value={
              ret.tracking_number
                ? `${ret.tracking_number}${ret.carrier_info ? ` · ${ret.carrier_info}` : ''}`
                : '—'
            }
          />
        </div>
        <ReturnStatusManager
          returnId={ret.id}
          number={ret.number}
          status={ret.status}
          adminNotes={ret.admin_notes}
        />
      </Section>

      <Section title="Cliente">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Field label="Nombre" value={ret.customer_name} />
          <Field label="Correo" value={ret.customer_email} />
          <Field label="Teléfono" value={ret.customer_phone} />
        </div>
      </Section>

      <Section title="Información de recogida">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Field label="Dirección" value={ret.pickup_address} />
          <Field label="Municipio" value={ret.pickup_city} />
          <Field label="Departamento" value={ret.pickup_department} />
          <Field label="Notas" value={ret.pickup_notes || '—'} />
          <Field
            label="Recogida programada"
            value={ret.pickup_scheduled_at ? formatOrderDate(ret.pickup_scheduled_at) : '—'}
          />
          <Field
            label="Recibida en bodega"
            value={ret.received_at ? formatOrderDate(ret.received_at) : '—'}
          />
        </div>
      </Section>

      <Section title="Productos">
        <div className="flex flex-col divide-y divide-gray-100 dark:divide-gray-800">
          {ret.items.map((item) => (
            <ReturnItemDetail key={item.id} item={item} />
          ))}
        </div>
        <div className="flex items-center justify-between pt-4 mt-2 border-t border-gray-100 dark:border-gray-800 text-sm">
          <span className="text-gray-500 dark:text-gray-400">Valor de los productos</span>
          <span className="font-bold">{formatMoney(itemsTotal)}</span>
        </div>
      </Section>

      {(ret.inspection_result || ret.refund_amount != null || ret.refunded_at) && (
        <Section title="Inspección y reembolso">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Field
              label="Resultado de inspección"
              value={ret.inspection_result ? RETURN_STATUS_LABELS[ret.inspection_result] : '—'}
            />
            <Field label="Notas de inspección" value={ret.inspection_notes || '—'} />
            <div />
            <Field
              label="Valor reembolsado"
              value={
                ret.refund_amount != null ? (
                  <span className="font-bold">{formatMoney(ret.refund_amount)}</span>
                ) : (
                  '—'
                )
              }
            />
            <Field label="Medio de reembolso" value={ret.refund_method || '—'} />
            <Field label="Referencia" value={ret.refund_reference || '—'} />
            <Field
              label="Reembolsada el"
              value={ret.refunded_at ? formatOrderDate(ret.refunded_at) : '—'}
            />
          </div>
        </Section>
      )}

      <Section title="Historial de estados">
        <ol className="flex flex-col gap-3">
          {ret.history.map((entry) => (
            <li key={entry.id} className="flex items-center gap-3 text-sm">
              <span className="text-xs text-gray-400 dark:text-gray-500 w-40 shrink-0">
                {formatOrderDate(entry.created_at)} {formatOrderTime(entry.created_at)}
              </span>
              <span>
                {entry.previous_status
                  ? `${RETURN_STATUS_LABELS[entry.previous_status]} → ${RETURN_STATUS_LABELS[entry.status]}`
                  : RETURN_STATUS_LABELS[entry.status]}
              </span>
            </li>
          ))}
        </ol>
      </Section>

      {ret.admin_notes && (
        <Section title="Observaciones">
          <p className="text-sm whitespace-pre-line text-gray-700 dark:text-gray-300">
            {ret.admin_notes}
          </p>
        </Section>
      )}
    </div>
  )
}
