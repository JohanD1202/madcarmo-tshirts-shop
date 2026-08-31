import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { getCurrentUser } from '@/lib/auth/get_current_user'
import { getReturnDetailForProfile } from '@/lib/services/return_service'
import { formatOrderDate } from '@/lib/utils/format_date'
import { formatMoney } from '@/lib/utils/format_money'
import { RETURN_STATUS_LABELS } from '@/lib/returns/return_constants'
import { ReturnStatusBadge } from '@/components/returns/ReturnStatusBadge'
import ReturnItemDetail from '@/components/returns/ReturnItemDetail'
import DownloadReturnPdfButton from '@/components/returns/DownloadReturnPdfButton'
import CopyReferenceButton from '@/components/ui/CopyReferenceButton'

export default async function MiDevolucionDetallePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await getCurrentUser()
  if (!user) return null

  const ret = await getReturnDetailForProfile(user.id, id)
  if (!ret) notFound()

  const itemsTotal = ret.items.reduce((sum, item) => sum + item.unit_price * item.quantity, 0)

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 dark:bg-gray-900 dark:border-gray-800 p-6 sm:p-8 flex flex-col gap-6">
      <div>
        <Link
          href="/mi-cuenta/devoluciones"
          className="inline-flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-gray-100 transition mb-4"
        >
          <ArrowLeft size={14} />
          Volver a mis devoluciones
        </Link>
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h2 className="text-lg font-semibold inline-flex items-center gap-2">
              Devolución {ret.number}
              <CopyReferenceButton reference={ret.number} entityLabel="Número de devolución" />
            </h2>
            <p className="text-xs text-gray-400 dark:text-gray-500 mt-0.5">
              {formatOrderDate(ret.created_at)}
              {ret.order_reference ? ` · Pedido ${ret.order_reference}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <ReturnStatusBadge status={ret.status} />
            <DownloadReturnPdfButton ret={ret} context="customer" />
          </div>
        </div>
      </div>

      {ret.status === 'informacion_adicional_requerida' && ret.admin_notes && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/30 p-4 text-sm text-amber-800 dark:text-amber-300 whitespace-pre-line">
          <p className="font-medium mb-1">Necesitamos información adicional</p>
          {ret.admin_notes}
        </div>
      )}

      <section>
        <h3 className="text-sm font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-3">
          Productos
        </h3>
        <div className="flex flex-col divide-y divide-gray-100 dark:divide-gray-800">
          {ret.items.map((item) => (
            <ReturnItemDetail key={item.id} item={item} />
          ))}
        </div>
        <div className="flex items-center justify-between pt-3 mt-1 border-t border-gray-100 dark:border-gray-800 text-sm">
          <span className="text-gray-500 dark:text-gray-400">Valor de los productos</span>
          <span className="font-bold">{formatMoney(itemsTotal)}</span>
        </div>
      </section>

      <section>
        <h3 className="text-sm font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-3">
          Recogida
        </h3>
        <p className="text-sm text-gray-700 dark:text-gray-300">
          {ret.pickup_address}, {ret.pickup_city}, {ret.pickup_department}
        </p>
        {ret.pickup_notes && (
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">{ret.pickup_notes}</p>
        )}
        {ret.tracking_number && (
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Guía: {ret.tracking_number}
            {ret.carrier_info ? ` · ${ret.carrier_info}` : ''}
          </p>
        )}
      </section>

      {ret.refunded_at && (
        <section>
          <h3 className="text-sm font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-3">
            Reembolso
          </h3>
          <p className="text-sm text-gray-700 dark:text-gray-300">
            {ret.refund_amount != null && (
              <span className="font-bold text-gray-900 dark:text-gray-100">
                {formatMoney(ret.refund_amount)}
              </span>
            )}
            {ret.refund_method ? ` · ${ret.refund_method}` : ''} · {formatOrderDate(ret.refunded_at)}
          </p>
        </section>
      )}

      <section>
        <h3 className="text-sm font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-3">
          Seguimiento
        </h3>
        <ol className="flex flex-col gap-2">
          {ret.history.map((entry) => (
            <li key={entry.id} className="flex items-center gap-3 text-sm">
              <span className="text-xs text-gray-400 dark:text-gray-500 w-28 shrink-0">
                {formatOrderDate(entry.created_at)}
              </span>
              <span>{RETURN_STATUS_LABELS[entry.status]}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  )
}
