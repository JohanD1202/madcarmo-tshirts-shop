import Link from 'next/link'
import Image from 'next/image'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { getCurrentUser } from '@/lib/auth/get_current_user'
import { getReturnDetailForProfile } from '@/lib/services/return_service'
import { formatOrderDate } from '@/lib/utils/format_date'
import { formatMoney } from '@/lib/utils/format_money'
import { RETURN_REASON_LABELS, RETURN_STATUS_LABELS } from '@/lib/returns/return_constants'
import { ReturnStatusBadge } from '@/components/returns/ReturnStatusBadge'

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
            <h2 className="text-lg font-semibold">Devolución {ret.number}</h2>
            <p className="text-xs text-gray-400 dark:text-gray-500 mt-0.5">
              {formatOrderDate(ret.created_at)}
              {ret.order_reference ? ` · Pedido ${ret.order_reference}` : ''}
            </p>
          </div>
          <ReturnStatusBadge status={ret.status} />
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
            <div key={item.id} className="py-4 first:pt-0 last:pb-0">
              <div className="flex items-start gap-4">
                {item.image_url ? (
                  <Image
                    src={item.image_url}
                    alt={item.product_name}
                    width={56}
                    height={56}
                    className="w-14 h-14 object-cover rounded-lg shrink-0"
                  />
                ) : (
                  <div className="w-14 h-14 bg-gray-100 dark:bg-gray-800 rounded-lg shrink-0" />
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium">{item.product_name}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                    {[item.color, item.size].filter(Boolean).join(' · ') || '—'} · Cantidad:{' '}
                    {item.quantity}
                  </p>
                  <p className="text-sm mt-1">
                    <span className="text-gray-400 dark:text-gray-500">Motivo: </span>
                    {RETURN_REASON_LABELS[item.reason] ?? item.reason}
                  </p>
                  {item.reason_detail && (
                    <p className="text-sm text-gray-600 dark:text-gray-400 whitespace-pre-line">
                      {item.reason_detail}
                    </p>
                  )}
                  {item.evidence.length > 0 && (
                    <div className="flex flex-wrap gap-2 mt-2">
                      {item.evidence.map((ev) =>
                        ev.signed_url ? (
                          <a key={ev.id} href={ev.signed_url} target="_blank" rel="noopener noreferrer">
                            <Image
                              src={ev.signed_url}
                              alt="Evidencia"
                              width={64}
                              height={64}
                              className="w-16 h-16 object-cover rounded-lg border dark:border-gray-800"
                              unoptimized
                            />
                          </a>
                        ) : null
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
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
            {ret.refund_amount != null ? formatMoney(ret.refund_amount) : ''}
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
