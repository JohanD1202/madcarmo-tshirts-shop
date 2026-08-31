import Link from 'next/link'
import { getCurrentUser } from '@/lib/auth/get_current_user'
import { getReturnsByProfile } from '@/lib/services/return_service'
import { formatOrderDate } from '@/lib/utils/format_date'
import { ReturnStatusBadge } from '@/components/returns/ReturnStatusBadge'

export default async function MisDevolucionesPage() {
  const user = await getCurrentUser()
  if (!user) return null

  const returns = await getReturnsByProfile(user.id)

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 dark:bg-gray-900 dark:border-gray-800 p-6 sm:p-8">
      <h2 className="text-lg font-semibold mb-2">Mis devoluciones</h2>
      <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">
        Las solicitudes de devolución se crean desde <strong>Pedidos</strong>, en un pedido entregado.
      </p>

      {returns.length === 0 ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">Aún no tienes solicitudes de devolución.</p>
      ) : (
        <div className="flex flex-col gap-4">
          {returns.map((ret) => (
            <Link
              key={ret.id}
              href={`/mi-cuenta/devoluciones/${ret.id}`}
              className="border border-gray-200 dark:border-gray-800 rounded-xl p-5 transition hover:border-gray-300 dark:hover:border-gray-700"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold">{ret.number}</p>
                  <p className="text-xs text-gray-400 dark:text-gray-500 mt-0.5">
                    {formatOrderDate(ret.created_at)}
                    {ret.order_reference ? ` · Pedido ${ret.order_reference}` : ''}
                  </p>
                </div>
                <ReturnStatusBadge status={ret.status} />
              </div>
              <p className="text-sm text-gray-600 dark:text-gray-400 mt-3">
                {ret.items_count} producto{ret.items_count === 1 ? '' : 's'} en esta solicitud
              </p>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
